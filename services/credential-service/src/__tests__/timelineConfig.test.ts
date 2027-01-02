import crypto from 'node:crypto';
import http from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetEnvCache } from '../config/env.js';
import {
  type TimelineEventItem,
  sortAndNormalizeTimelineEvents,
  timelineUpdatePayloadSchema,
} from '../lib/timelineConfig.js';

export const DEFAULT_TIMELINE_EVENTS: TimelineEventItem[] = [
  {
    key: 'registration_opens',
    title: 'Registration Opens',
    date: '2026-12-15',
    start_time: '00:00',
    end_time: '',
    badge: 'Phase 00 · Enlistment',
    description: 'Registration officially opens for CyRA CTF 1.0.',
    display_order: 1,
    visible: true,
  },
  {
    key: 'registration_closes',
    title: 'Registration Closes',
    date: '2027-01-05',
    start_time: '23:59',
    end_time: '',
    badge: 'Phase 01 · Enlistment Closes',
    description:
      'Final deadline for Internal and External team registrations and payment submissions.',
    display_order: 2,
    visible: true,
  },
  {
    key: 'online_qualifiers_start',
    title: 'Online Qualifiers Start',
    date: '2027-01-09',
    start_time: '18:00',
    end_time: '',
    badge: 'Round 1 · Jeopardy Begins',
    description:
      '24-hour online Jeopardy CTF qualifiers begin featuring Web, PWN, RE, Crypto, Linux, Forensics, OSINT, Misc, and Threat Intel challenges.',
    display_order: 3,
    visible: true,
  },
  {
    key: 'online_qualifiers_end',
    title: 'Online Qualifiers End',
    date: '2027-01-10',
    start_time: '18:00',
    end_time: '',
    badge: 'Round 1 · Jeopardy Ends',
    description:
      '24-hour online Jeopardy CTF concludes and scoreboard freezes for Round 2 finalist verification.',
    display_order: 4,
    visible: true,
  },
  {
    key: 'offline_finals',
    title: 'Offline Finals',
    date: '2027-01-23',
    start_time: '10:00',
    end_time: '18:00',
    badge: 'Round 2 · King of the Hill',
    description:
      'Offline King of the Hill (KoTH) final round. Accommodation and meals provided for finalists.',
    display_order: 5,
    visible: true,
  },
  {
    key: 'award_ceremony',
    title: 'Award Ceremony',
    date: '2027-01-23',
    start_time: '18:00',
    end_time: '19:00',
    badge: 'Venue: Seminar Hall',
    description:
      'Closing ceremony, Internal & External awards, certificates, and Prize Pool distribution.',
    display_order: 6,
    visible: true,
  },
];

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

  it('PATCH /api/admin/timeline updates canonical timestamps without touching registration_open or closure_reason', async () => {
    process.env.SUPABASE_URL = 'https://example-project.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.anon.placeholder';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.service_role.placeholder';
    process.env.RESEND_API_KEY = 're_test_123456';
    process.env.EMAIL_FROM = 'CyRA CTF <ctf@example.com>';
    process.env.CREDENTIAL_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
    process.env.NODE_ENV = 'test';
    Object.assign(process.env, {
      CYRA_SCHEMA_MODE:'fresh',
      PDF_STORAGE_UPLOAD_HMAC_SECRET:'b'.repeat(64),
      PDF_STORAGE_ADMIN_HMAC_SECRET:'c'.repeat(64),
      PDF_DRIVE_ROOT_FOLDER_ID:'offline_root',
      PDF_STORAGE_BRIDGE_URL:'https://script.google.com/macros/s/offline_only/exec'
    });
    resetEnvCache();

    let updatedPatch: Record<string, unknown> | null = null;
    let reads=0;
    const savedConfigState = {
      event_name:'Offline event',award_venue:'Old hall',min_team_size:1,max_team_size:4,
      fee_per_participant_inr:200,updated_at:'2026-12-11T00:00:00Z',closed_by:'private-marker',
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
        abortSignal: () => chain,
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
          if(table==='event_config')reads++;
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
        rpc: () => ({
          abortSignal: async () => ({
            data: { total_teams: 0, total_participants: 0 },
            error: null,
          }),
        }),
      }),
    }));

    // This suite isolates configuration writes. Session guards have a separate HTTP suite.
    vi.doMock('../security/auth.js',async(importOriginal)=>({
      ...await importOriginal<typeof import('../security/auth.js')>(),
      requireAdmin:()=> (req:import('express').Request,_res:unknown,next:()=>void)=>{
        req.admin={id:'admin-1',email:'admin@cyra.example',role:'super_admin',fullName:'Admin'};
        next();
      }
    }));
    const { createApp } = await import('../index.js');
    const app = createApp();
    const server = http.createServer(app);
    await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });

    try {
      const addr = server.address() as { port: number };
      const api='http://127.0.0.1:'+addr.port+'/api/';
      const read=async()=>{const response=await fetch(api+'public/stats');expect(response.status).toBe(200);return response.json()};
      const [first]=await Promise.all([read(),read(),read()]);
      expect(first.event.award_venue).toBe('Old hall');
      expect(first.registration_open).toBe(false);
      expect(JSON.stringify(first)).not.toContain('private-marker');
      expect(reads).toBe(1);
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
      expect(updatedPatch).toHaveProperty('registration_closes_at','2027-01-05T23:59:59+05:30');
      expect(updatedPatch).toHaveProperty('registration_opens_at','2026-12-18T00:00:00+05:30');
      expect(savedConfigState.timeline_events[0]).not.toHaveProperty('date');
      expect(savedConfigState.registration_open).toBe(false);
      expect(savedConfigState.closure_reason).toBe('manual_closed');

      const body = (await res.json()) as {
        events: Array<{ key: string; date: string; visible: boolean }>;
      };
      const updatedRegOpens = body.events.find((e) => e.key === 'registration_opens');
      expect(updatedRegOpens?.date).toBe('2026-12-18');
      expect(updatedRegOpens?.visible).toBe(false);
      expect((await read()).schedule.registration_opens_at).toBe('2026-12-18T00:00:00+05:30');
      const settings=await fetch(api+'admin/event-config',{method:'PATCH',headers:{
        'Content-Type':'application/json',Authorization:'Bearer mock-admin-token'
      },body:JSON.stringify({award_venue:'New hall'})});
      expect(settings.status).toBe(200);
      expect((await read()).event.award_venue).toBe('New hall');
      const timeline=await fetch(api+'public/timeline');
      expect((await timeline.json()).award_venue).toBe('New hall');
      expect(reads).toBe(5);
      const invalid=await fetch(api+'public/check-availability',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({emails:Array(5).fill('a@example.invalid')})});
      expect(invalid.status).toBe(400);
    } finally {
      await new Promise<void>((resolve) => { server.close(() => resolve()); });
    }
  });
});
