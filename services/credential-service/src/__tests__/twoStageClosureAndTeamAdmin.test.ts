import crypto from 'node:crypto';
import http from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetEnvCache } from '../config/env.js';

function createChainableQuery(resolver: () => Promise<{ data: unknown; error: unknown; count?: number | null }>) {
  const chain: Record<string, unknown> = {
    select: () => chain,
    insert: () => chain,
    update: () => chain,
    upsert: () => chain,
    delete: () => chain,
    eq: () => chain,
    neq: () => chain,
    in: () => chain,
    ilike: () => chain,
    or: () => chain,
    order: () => chain,
    limit: () => chain,
    range: () => chain,
    single: () => resolver(),
    maybeSingle: () => resolver(),
    then: (onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
      resolver().then(onFulfilled, onRejected),
  };
  return chain;
}

describe('centralized closure enforcement, two-stage payment, and leader email workflow', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    resetEnvCache();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('computes manual_closed (no counts), deadline_reached (with counts), and capacity_reached (with counts)', async () => {
    process.env.SUPABASE_URL = 'https://example-project.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.anon.placeholder';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.service_role.placeholder';
    process.env.RESEND_API_KEY = 're_test_123456';
    process.env.EMAIL_FROM = 'CyRA CTF <ctf@example.com>';
    process.env.CREDENTIAL_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
    process.env.NODE_ENV = 'test';
    resetEnvCache();

    let mockConfig: Record<string, unknown> = {
      id: 'cfg-1',
      registration_open: false,
      closure_reason: 'manual_closed',
      closed_at: '2026-12-09T00:00:00Z',
      registration_closes_at: '2027-01-05T23:59:59+05:30',
      max_team_size: 4,
    };
    let mockTeams = [{ team_size: 4 }, { team_size: 3 }];

    vi.doMock('../config/supabase.js', () => ({
      resetSupabaseAdminCache: () => {},
      getSupabaseAdmin: () => ({
        from: (table: string) =>
          createChainableQuery(async () => {
            if (table === 'event_config') return { data: mockConfig, error: null };
            if (table === 'teams') return { data: mockTeams, error: null };
            return { data: [], error: null };
          }),
      }),
    }));

    const { getPublicRegistrationStats } = await import('../services/registrationService.js');

    // 1. Manual closure suppresses all counts and standardizes public status label to CLOSED
    const manual = await getPublicRegistrationStats();
    expect(manual.registration_status).toBe('manual_closed');
    expect(manual.closure_reason).toBe('manual_closed');
    expect(manual.status_label).toBe('CLOSED');
    expect(manual.show_counts).toBe(false);
    expect(manual.total_teams).toBeNull();
    expect(manual.total_participants).toBeNull();
    expect(manual.remaining_participants).toBeNull();

    // 2. Deadline reached preserves internal closure reason & counts with standardized CLOSED label
    mockConfig = {
      id: 'cfg-1',
      registration_open: true,
      closure_reason: 'open',
      closed_at: null,
      registration_closes_at: '2020-01-01T00:00:00Z',
      max_team_size: 4,
    };
    const deadline = await getPublicRegistrationStats();
    expect(deadline.registration_status).toBe('deadline_reached');
    expect(deadline.closure_reason).toBe('deadline_reached');
    expect(deadline.status_label).toBe('CLOSED');
    expect(deadline.show_counts).toBe(true);
    expect(deadline.total_teams).toBe(2);
    expect(deadline.total_participants).toBe(7);

    // 3. Capacity reached preserves internal closure reason & counts with standardized CLOSED label
    mockConfig = {
      id: 'cfg-1',
      registration_open: true,
      closure_reason: 'open',
      closed_at: null,
      registration_closes_at: '2027-01-05T23:59:59+05:30',
      max_team_size: 4,
    };
    mockTeams = Array.from({ length: 500 }, () => ({ team_size: 4 }));
    const capacity = await getPublicRegistrationStats();
    expect(capacity.registration_status).toBe('capacity_reached');
    expect(capacity.closure_reason).toBe('capacity_reached');
    expect(capacity.status_label).toBe('CLOSED');
    expect(capacity.show_counts).toBe(true);
    expect(capacity.total_participants).toBe(2000);
    expect(capacity.remaining_participants).toBe(0);
  });

  it('rejects public registration HTTP init with 403 when registration is manually closed', async () => {
    process.env.SUPABASE_URL = 'https://example-project.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.anon.placeholder';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.service_role.placeholder';
    process.env.RESEND_API_KEY = 're_test_123456';
    process.env.EMAIL_FROM = 'CyRA CTF <ctf@example.com>';
    process.env.CREDENTIAL_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
    process.env.NODE_ENV = 'test';
    resetEnvCache();

    vi.doMock('../config/supabase.js', () => ({
      resetSupabaseAdminCache: () => {},
      getSupabaseAdmin: () => ({
        from: (table: string) =>
          createChainableQuery(async () => {
            if (table === 'event_config') {
              return {
                data: {
                  id: 'cfg-1',
                  registration_open: false,
                  closure_reason: 'manual_closed',
                  registration_closes_at: '2027-01-05T23:59:59+05:30',
                  max_team_size: 4,
                },
                error: null,
              };
            }
            return { data: [], error: null };
          }),
      }),
    }));

    const { createApp } = await import('../index.js');
    const app = createApp();
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

    try {
      const addr = server.address() as { port: number };
      const res = await fetch(`http://127.0.0.1:${addr.port}/api/public/registrations/init`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: 'idem-closed-check-1',
          teamName: 'ClosedTeamCheck',
          teamCategory: 'external',
          collegeName: 'PSG College of Technology',
          transactionId: '123456789012',
          acceptedTermsAndPrivacy: true,
          participants: [
            {
              full_name: 'Aoi Takahashi',
              ctf_username: 'aoi_closed_1',
              college_name: 'PSG College of Technology',
              phone_number: '+919876543210',
              email: 'aoi@example.com',
              is_leader: true,
            },
          ],
        }),
      });
      expect(res.status).toBe(403);
      const body = (await res.json()) as { error: string };
      expect(body.error).toBe('Registration Closed');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('keeps Stage 1 pending with zero credentials, and Stage 2 payment confirmation generates credentials once & queues leader email', async () => {
    process.env.SUPABASE_URL = 'https://example-project.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.anon.placeholder';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.service_role.placeholder';
    process.env.RESEND_API_KEY = 're_test_123456';
    process.env.EMAIL_FROM = 'CyRA CTF <ctf@example.com>';
    process.env.CREDENTIAL_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
    process.env.NODE_ENV = 'test';
    resetEnvCache();

    const teamUpdates: Array<Record<string, unknown>> = [];
    const paymentUpdates: Array<Record<string, unknown>> = [];
    const insertedCreds: Array<Record<string, unknown>> = [];
    const queuedEmails: Array<Record<string, unknown>> = [];
    let teamState = {
      id: 'team-1',
      registration_reference: 'CYRA-2027-001122',
      team_name: 'KitsuneOps',
      team_category: 'external',
      team_size: 2,
      expected_amount_inr: 500,
      leader_name: 'Leader One',
      leader_email: 'leader@example.com',
      transaction_id: '123456789012',
      payment_status: 'pending_verification',
      registration_status: 'pending_verification',
      upload_status: 'uploading',
    };

    vi.doMock('../config/supabase.js', () => ({
      resetSupabaseAdminCache: () => {},
      getSupabaseAdmin: () => ({
        rpc: async (fn: string) => {
          if (fn === 'get_email_queue_summary') {
            return {
              data: {
                daily_limit: 90,
                sent_today: 0,
                remaining_today: 90,
                queued: queuedEmails.length,
                processing: 0,
                failed: 0,
                total_sent: 0,
              },
              error: null,
            };
          }
          return { data: [], error: null };
        },
        from: (table: string) => {
          let isInsert = false;
          let isUpdate = false;
          let pendingPayload: unknown = null;
          let isSingle = false;
          const chain: Record<string, unknown> = {
            select: () => chain,
            insert: (payload: unknown) => {
              isInsert = true;
              pendingPayload = payload;
              return chain;
            },
            upsert: (payload: unknown) => {
              isInsert = true;
              pendingPayload = payload;
              return chain;
            },
            update: (payload: unknown) => {
              isUpdate = true;
              pendingPayload = payload;
              return chain;
            },
            eq: () => chain,
            neq: () => chain,
            in: () => chain,
            order: () => chain,
            limit: () => chain,
            single: async () => {
              isSingle = true;
              return resolve();
            },
            maybeSingle: async () => {
              isSingle = true;
              return resolve();
            },
            then: (onF: (v: unknown) => unknown, onR?: (e: unknown) => unknown) =>
              resolve().then(onF, onR),
          };

          async function resolve(): Promise<{ data: unknown; error: unknown }> {
            if (table === 'event_config') {
              return {
                data: {
                  id: 'cfg-1',
                  registration_open: true,
                  closure_reason: 'open',
                  outgoing_emails_enabled: false, // Paused during testing
                  registration_closes_at: '2027-01-05T23:59:59+05:30',
                  max_team_size: 4,
                },
                error: null,
              };
            }
            if (table === 'teams') {
              if (isUpdate && pendingPayload) {
                const p = pendingPayload as Record<string, unknown>;
                teamUpdates.push(p);
                teamState = { ...teamState, ...p };
                return { data: isSingle ? teamState : [teamState], error: null };
              }
              return { data: isSingle ? teamState : [teamState], error: null };
            }
            if (table === 'participants') {
              return {
                data: [
                  {
                    id: 'part-1',
                    team_id: 'team-1',
                    full_name: 'Leader One',
                    ctf_username: 'leader_01',
                    college_name: 'PSG College of Technology',
                    is_leader: true,
                  },
                  {
                    id: 'part-2',
                    team_id: 'team-1',
                    full_name: 'Member Two',
                    ctf_username: 'member_02',
                    college_name: 'PSG College of Technology',
                    is_leader: false,
                  },
                ],
                error: null,
              };
            }
            if (table === 'registration_documents') {
              return {
                data: [
                  { id: 'd1', document_type: 'college_id', participant_id: 'part-1', upload_status: 'uploaded', drive_file_id: 'f1' },
                  { id: 'd2', document_type: 'college_id', participant_id: 'part-2', upload_status: 'uploaded', drive_file_id: 'f2' },
                  { id: 'd3', document_type: 'payment_proof', participant_id: null, upload_status: 'uploaded', drive_file_id: 'f3' },
                ],
                error: null,
              };
            }
            if (table === 'payments') {
              if (isUpdate && pendingPayload) {
                paymentUpdates.push(pendingPayload as Record<string, unknown>);
              }
              return { data: { id: 'pay-1' }, error: null };
            }
            if (table === 'ctf_credentials') {
              if (isInsert && Array.isArray(pendingPayload)) {
                insertedCreds.push(...(pendingPayload as Array<Record<string, unknown>>));
                return { data: insertedCreds, error: null };
              }
              return { data: insertedCreds, error: null };
            }
            if (table === 'email_queue') {
              if (isInsert && pendingPayload) {
                const entry = pendingPayload as Record<string, unknown>;
                if (!queuedEmails.some((q) => q.idempotency_key === entry.idempotency_key)) {
                  queuedEmails.push(entry);
                }
                return { data: entry, error: null };
              }
              return { data: null, error: null };
            }
            return { data: [], error: null };
          }
          return chain;
        },
      }),
    }));

    const { finalizeTeamRegistration } = await import('../services/registrationService.js');
    const { confirmTeamPaymentAndReleaseCredentials } = await import('../services/adminReviewService.js');

    // Stage 1: Submission keeps payment pending, zero credentials generated, Stage 1 leader email queued
    const stage1 = await finalizeTeamRegistration('team-1');
    expect(stage1.payment_status).toBe('pending_verification');
    expect(stage1.registration_status).toBe('pending_verification');
    expect(stage1.credentials_generated).toBe(0);
    expect(insertedCreds).toHaveLength(0);
    expect(queuedEmails).toHaveLength(1);
    expect(queuedEmails[0].email_type).toBe('registration_acknowledgement');
    expect(queuedEmails[0].recipient_email).toBe('leader@example.com');

    // Stage 2: Explicit Admin Payment Confirmation generates 2 encrypted credentials ONCE & queues 1 leader email
    const stage2 = await confirmTeamPaymentAndReleaseCredentials({
      teamId: 'team-1',
      notes: 'Verified by finance team',
      admin: {
        id: 'admin-1',
        email: 'admin@example.com',
        fullName: 'Admin',
        role: 'super_admin',
      },
    });
    expect(stage2.payment_status).toBe('approved');
    expect(stage2.registration_status).toBe('approved');
    expect(stage2.credentials_generated).toBe(2);
    expect(insertedCreds).toHaveLength(2);
    expect(queuedEmails).toHaveLength(2);
    expect(queuedEmails[1].email_type).toBe('ctf_credentials');
    expect(queuedEmails[1].recipient_email).toBe('leader@example.com');

    // Repeating confirm payment is idempotent: zero duplicate credentials or duplicate emails
    const repeat = await confirmTeamPaymentAndReleaseCredentials({
      teamId: 'team-1',
      admin: {
        id: 'admin-1',
        email: 'admin@example.com',
        fullName: 'Admin',
        role: 'super_admin',
      },
    });
    expect(repeat.already_confirmed).toBe(true);
    expect(repeat.credentials_generated).toBe(0);
    expect(insertedCreds).toHaveLength(2);
    expect(queuedEmails).toHaveLength(2);
  });
});
