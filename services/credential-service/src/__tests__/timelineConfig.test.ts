import crypto from 'node:crypto';
import http from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetEnvCache } from '../config/env.js';
import {
  DEFAULT_TIMELINE_EVENTS,
  sortAndNormalizeTimelineEvents,
  timelineUpdatePayloadSchema,
} from '../lib/timelineConfig.js';

describe('admin timeline management validation & isolation from registration closure', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    resetEnvCache();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('validates all 6 timeline events, rejects invalid calendar dates and reversed time windows', () => {
    const valid = timelineUpdatePayloadSchema.safeParse({
      events: DEFAULT_TIMELINE_EVENTS,
    });
    expect(valid.success).toBe(true);

    const badDate = timelineUpdatePayloadSchema.safeParse({
      events: DEFAULT_TIMELINE_EVENTS.map((ev) =>
        ev.key === 'registration_opens' ? { ...ev, date: '2027-02-30' } : ev
      ),
    });
    expect(badDate.success).toBe(false);

    const reversedTimes = timelineUpdatePayloadSchema.safeParse({
      events: DEFAULT_TIMELINE_EVENTS.map((ev) =>
        ev.key === 'offline_finals' ? { ...ev, start_time: '18:00', end_time: '09:00' } : ev
      ),
    });
    expect(reversedTimes.success).toBe(false);

    const sorted = sortAndNormalizeTimelineEvents(
      DEFAULT_TIMELINE_EVENTS.map((ev) => {
        if (ev.key === 'award_ceremony') return { ...ev, display_order: 1 };
        if (ev.key === 'registration_opens') return { ...ev, display_order: 2 };
        return ev;
      })
    );
    expect(sorted[0].key).toBe('award_ceremony');
  });

  it('PATCH /api/admin/timeline updates only display timeline fields without touching registration_open or closure_reason', async () => {
    process.env.SUPABASE_URL = 'https://example-project.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.anon.placeholder';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.service_role.placeholder';
    process.env.RESEND_API_KEY = 're_test_123456';
    process.env.EMAIL_FROM = 'CyRA CTF <ctf@example.com>';
    process.env.CREDENTIAL_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
    process.env.NODE_ENV = 'test';
    resetEnvCache();

    let updatedPatch: Record<string, unknown> | null = null;
    const savedConfigState = {
      id: 'cfg-1',
      registration_open: false,
      closure_reason: 'manual_closed',
      timeline_events: DEFAULT_TIMELINE_EVENTS,
      timeline_updated_at: '2026-12-11T00:00:00Z',
    };

    const makeChain = (table: string) => {
      const chain: Record<string, unknown> = {
        select: () => chain,
        insert: () => Promise.resolve({ data: null, error: null }),
        update: (patch: Record<string, unknown>) => {
          if (table === 'event_config') {
            updatedPatch = patch;
            Object.assign(savedConfigState, patch);
          }
          return chain;
        },
        eq: () => chain,
        limit: () => chain,
        single: () => {
          if (table === 'admin_users') {
            return Promise.resolve({
              data: {
                id: 'admin-1',
                email: 'admin@cyra.example',
                full_name: 'Admin User',
                role: 'super_admin',
                is_active: true,
              },
              error: null,
            });
          }
          return Promise.resolve({ data: savedConfigState, error: null });
        },
        maybeSingle: () => {
          if (table === 'admin_users') {
            return Promise.resolve({
              data: {
                id: 'admin-1',
                email: 'admin@cyra.example',
                full_name: 'Admin User',
                role: 'super_admin',
                is_active: true,
              },
              error: null,
            });
          }
          return Promise.resolve({ data: savedConfigState, error: null });
        },
      };
      return chain;
    };

    vi.doMock('../config/supabase.js', () => ({
      resetSupabaseAdminCache: () => {},
      getSupabaseAdmin: () => ({
        auth: {
          getUser: async () => ({
            data: { user: { id: 'admin-1', email: 'admin@cyra.example' } },
            error: null,
          }),
        },
        from: (table: string) => makeChain(table),
      }),
    }));

    const { createApp } = await import('../index.js');
    const app = createApp();
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

    try {
      const addr = server.address() as { port: number };
      const editedEvents = DEFAULT_TIMELINE_EVENTS.map((ev) =>
        ev.key === 'registration_opens'
          ? { ...ev, date: '2026-12-18', visible: false }
          : ev
      );

      const res = await fetch(`http://127.0.0.1:${addr.port}/api/admin/timeline`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer mock-admin-token',
        },
        body: JSON.stringify({ events: editedEvents }),
      });

      expect(res.status).toBe(200);
      expect(updatedPatch).not.toBeNull();
      expect(updatedPatch).not.toHaveProperty('registration_open');
      expect(updatedPatch).not.toHaveProperty('closure_reason');
      expect(updatedPatch).not.toHaveProperty('registration_closes_at');
      expect(savedConfigState.registration_open).toBe(false);
      expect(savedConfigState.closure_reason).toBe('manual_closed');

      const body = (await res.json()) as {
        events: Array<{ key: string; date: string; visible: boolean }>;
      };
      const updatedRegOpens = body.events.find((e) => e.key === 'registration_opens');
      expect(updatedRegOpens?.date).toBe('2026-12-18');
      expect(updatedRegOpens?.visible).toBe(false);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
