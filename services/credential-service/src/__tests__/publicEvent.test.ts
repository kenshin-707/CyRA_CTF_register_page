import { it, expect, vi, afterEach } from 'vitest';
import { invalidatePublicEvent, readPublicEvent } from '../services/publicEvent.js';
const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('../config/supabase.js', () => ({
  getSupabaseAdmin() {
    const chain = {
      select: () => chain,
      limit: () => chain,
      abortSignal: () => chain,
      maybeSingle: query,
    };
    return { from: () => chain };
  },
}));
const data = {
  updated_at: '2026-01-01T00:00Z',
  registration_open: true,
  closure_reason: 'open',
  event_name: 'Test',
  min_team_size: 1,
  max_team_size: 4,
  fee_per_participant_inr: 200,
  award_venue: 'Test Hall',
  closed_by: 'private',
  timeline_events: [{ key: 'registration_opens', internal: 'private' }],
};
afterEach(() => {
  invalidatePublicEvent();
  query.mockReset();
  vi.useRealTimers();
});
it('projects public fields, locks checkout and expires per-instance reads', async () => {
  vi.useFakeTimers();
  query.mockResolvedValue({ data });
  const snapshot = await readPublicEvent();
  expect(snapshot.registration_open).toBe(false);
  expect(JSON.stringify(snapshot)).not.toContain('private');
  await readPublicEvent();
  expect(query).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(5001);
  await readPublicEvent();
  expect(query).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(1050);
  await readPublicEvent(snapshot.revision + 1);
  expect(query).toHaveBeenCalledTimes(3);
});
it('rejects a failed read without caching failure', async () => {
  query.mockResolvedValueOnce({ error: Error() }).mockResolvedValueOnce({ data });
  await expect(readPublicEvent()).rejects.toThrow();
  expect((await readPublicEvent()).event.event_name).toBe('Test');
});
it('discards an earlier response arriving after invalidation', async () => {
  let release!: (value: unknown) => void;
  query
    .mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    )
    .mockResolvedValueOnce({ data: { ...data, event_name: 'New' } });
  const old = readPublicEvent();
  invalidatePublicEvent();
  await readPublicEvent();
  release({ data });
  expect((await old).event.event_name).toBe('New');
  expect(query).toHaveBeenCalledTimes(2);
});

it('keeps coordinator emails private while projecting names, phones and community support', async () => {
  const row = {
    ...data,
    contact_email: 'community@example.invalid',
    student_coordinator_1_name: 'Coordinator',
    student_coordinator_1_phone: '12345',
    student_coordinator_1_email: 'private1@example.invalid',
    student_coordinator_2_email: 'private2@example.invalid',
    staff_coordinator_email: 'private3@example.invalid',
  };
  query.mockResolvedValue({ data: row });
  const { event } = await readPublicEvent();
  expect(event).toMatchObject({
    contact_email: row.contact_email,
    student_coordinator_1_name: row.student_coordinator_1_name,
    student_coordinator_1_phone: row.student_coordinator_1_phone,
  });
  expect(Object.keys(event).filter((key) => key.endsWith('_email'))).toEqual(['contact_email']);
  invalidatePublicEvent();
  query.mockResolvedValue({ data: { ...row, contact_email: row.staff_coordinator_email.toUpperCase() } });
  expect((await readPublicEvent()).event.contact_email).toBeUndefined();
});
