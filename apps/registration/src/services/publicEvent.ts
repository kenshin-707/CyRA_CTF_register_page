import { z } from 'zod';
import type { PublicRegistrationStats, EventConfig } from '../lib/types';
const contact = z.string().nullish();
const instant = z.string().refine((v) => Number.isFinite(Date.parse(v)));
const milestone = z.object({
  key: z.enum([
    'registration_opens',
    'registration_closes',
    'online_qualifiers_start',
    'online_qualifiers_end',
    'offline_finals',
    'award_ceremony',
  ]),
  title: z.string(),
  badge: z.string(),
  description: z.string(),
  visible: z.boolean(),
  display_order: z.number(),
  date: z.string(),
  start_time: z.string(),
  end_time: z.string(),
});
const snapshot = z.object({
  revision: z.number().int().nonnegative(),
  event: z.object({
    event_name: z.string().min(1),
    award_venue: z.string(),
    fee_per_participant_inr: z.number().int().positive(),
    min_team_size: z.number().int().min(1).max(4),
    max_team_size: z.number().int().min(1).max(4),
    contact_email: contact,
    contact_phone: contact,
    discord_invite_url: contact,
    student_coordinator_1_name: contact,
    student_coordinator_1_phone: contact,
    student_coordinator_1_email: contact,
    student_coordinator_2_name: contact,
    student_coordinator_2_phone: contact,
    student_coordinator_2_email: contact,
    staff_coordinator_name: contact,
    staff_coordinator_email: contact,
    staff_coordinator_phone: contact,
  }),
  schedule: z.object({
    registration_opens_at: z.union([instant, z.literal('')]),
    registration_closes_at: instant,
    qualifiers_start_at: instant,
    qualifiers_end_at: instant,
    finals_start_at: instant,
    finals_end_at: instant,
    award_ceremony_start_at: instant,
    award_ceremony_end_at: instant,
    timeline_events: z.array(milestone).max(6).optional(),
    timeline_updated_at: contact,
  }),
  registration_status: z.enum(['manual_closed', 'deadline_reached', 'capacity_reached', 'open']),
  registration_open: z.boolean(),
  max_participants: z.number().int().positive(),
  total_teams: z.number().int().nonnegative().nullable(),
  total_participants: z.number().int().nonnegative().nullable(),
  show_counts: z.boolean(),
  final_team_grace_active: z.boolean(),
  capacity_reached: z.boolean(),
});
export type PublicSnapshot = PublicRegistrationStats & {
  revision: number;
  event: Partial<EventConfig>;
  schedule: Partial<EventConfig>;
};
export function parseSnapshot(value: unknown): PublicSnapshot {
  const s = snapshot.parse(value);
  const { registration_open: open, registration_status: reason, total_participants: count } = s;
  if (
    open !== (reason === 'open') ||
    s.event.min_team_size > s.event.max_team_size ||
    (open &&
      (s.capacity_reached ||
        count === null ||
        count >= s.max_participants ||
        !(
          Date.parse(s.schedule.registration_opens_at) <
          Date.parse(s.schedule.registration_closes_at)
        )))
  )
    throw Error('Inconsistent availability');
  return {
    ...s,
    closure_reason: reason,
    registration_closes_at: s.schedule.registration_closes_at,
    closed_at: null,
    status_label: open ? 'OPEN' : 'CLOSED',
    min_remaining_teams: null,
    max_remaining_teams: null,
    remaining_participants: count === null ? null : Math.max(0, s.max_participants - count),
  };
}

export async function readSnapshot(signal: AbortSignal, revision = 0, onRetry?: () => void) {
  const path = '/api/public/stats' + (revision ? '?revision=' + revision : '');
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    let retryable = true;
    let delay = 300;
    try {
      const response = await fetch(path, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(4500)]),
        cache: 'no-store',
        redirect: 'error',
      });
      if (!response.ok) {
        retryable = [502, 503, 504].includes(response.status);
        const wait = Number(response.headers.get('Retry-After') || 0);
        if (wait > 1 || !Number.isFinite(wait)) retryable = false;
        delay = Math.max(delay, wait * 1000);
        throw Error();
      }
      const data = parseSnapshot(await response.json());
      if (data.revision < revision) {
        delay = 1050;
        throw Error();
      }
      return data;
    } catch {
      if (attempt || !retryable || signal.aborted) throw Error('Event information unavailable');
      onRetry?.();
      await new Promise((resolve) => { setTimeout(resolve, delay + Math.random() * 120); });
    }
  }
}
