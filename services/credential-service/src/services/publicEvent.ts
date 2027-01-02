import { z } from 'zod';
import { getSupabaseAdmin } from '../config/supabase.js';
import { publicSchedule } from '../lib/schedule.js';
import { registrationStatusFor } from './registrationService.js';

// Never return a database row. Even nested card JSON must be projected.
const contact = z.string().nullish();
const card = z.object({
  key: z.string(),
  title: z.string(),
  date: z.string(),
  start_time: z.string(),
  end_time: z.string(),
  badge: z.string(),
  description: z.string(),
  display_order: z.number(),
  visible: z.boolean(),
});
const eventFields = z.object({
  event_name: z.string().trim().min(1),
  award_venue: z.string(),
  fee_per_participant_inr: z.number().int().positive(),
  min_team_size: z.number().int().min(1).max(4),
  max_team_size: z.number().int().min(1).max(4),
  contact_email: contact,
  contact_phone: contact,
  discord_invite_url: contact,
  student_coordinator_1_name: contact,
  student_coordinator_1_phone: contact,
  student_coordinator_2_name: contact,
  student_coordinator_2_phone: contact,
  staff_coordinator_name: contact,
  staff_coordinator_phone: contact,
});

async function load() {
  const supabase = getSupabaseAdmin();
  const [{ data, error }, { data: summary, error: summaryError }] = await Promise.all([
    supabase
      .from('event_config')
      .select('*')
      .limit(1)
      .abortSignal(AbortSignal.timeout(3500))
      .maybeSingle(),
    supabase
      .rpc('get_admin_dashboard_summary')
      .abortSignal(AbortSignal.timeout(3500)),
  ]);
  if (error || !data || !Number.isFinite(Date.parse(data.updated_at)))
    throw Error('Event unavailable');
  if (summaryError || !summary) throw Error('Event availability unavailable');
  const event = eventFields.parse(data);
  // Avoid republishing a private address accidentally copied into the support field.
  const support = event.contact_email?.trim().toLowerCase();
  if (support && [data.student_coordinator_1_email, data.student_coordinator_2_email, data.staff_coordinator_email]
    .some((email) => email?.trim().toLowerCase() === support)) {
    delete event.contact_email;
  }
  if (event.min_team_size > event.max_team_size) throw Error('Invalid event');
  const projected = publicSchedule(data);
  const schedule = {
    ...projected,
    timeline_events: projected.timeline_events.map((item) => card.parse(item)),
  };
  const totalTeams = Number((summary as { total_teams?: unknown }).total_teams ?? 0);
  const totalParticipants = Number(
    (summary as { total_participants?: unknown }).total_participants ?? 0,
  );
  // Driven by event_config.registration_open while enforcing schedule deadlines and capacity.
  const state = registrationStatusFor(
    {
      ...schedule,
      registration_open: data.registration_open === true,
      closure_reason: data.closure_reason,
      closed_at: data.closed_at ?? null,
      max_team_size: event.max_team_size,
    },
    totalTeams,
    totalParticipants,
  );
  const { raw_total_participants: _raw, max_team_size: _size, ...status } = state;
  return { ...status, event, schedule, revision: Date.parse(data.updated_at) };
}

type Snapshot = Awaited<ReturnType<typeof load>>;
let cached: { value: Snapshot; until: number; loaded: number } | undefined;
let pending: Promise<Snapshot> | undefined;
let generation = 0;
export function invalidatePublicEvent() {
  generation++;
  cached = undefined;
  pending = undefined;
}

export function readPublicEvent(revision = 0): Promise<Snapshot> {
  const now = Date.now();
  if (pending) return pending;
  // Bound revision-triggered refreshes even for untrusted callers.
  if (
    cached &&
    now < cached.until &&
    (revision <= cached.value.revision || now - cached.loaded < 1000)
  )
    return Promise.resolve(cached.value);
  const started = generation;
  pending = load()
    .then((snapshot) => {
      if (started !== generation) return readPublicEvent();
      const loaded = Date.now();
      cached = { value: snapshot, loaded, until: loaded + 5000 };
      return snapshot;
    })
    .finally(() => {
      if (started === generation) pending = undefined;
    });
  return pending;
}
