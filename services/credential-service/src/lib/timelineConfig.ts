import { z } from 'zod';

export type TimelineEventKey =
  | 'registration_opens'
  | 'registration_closes'
  | 'online_qualifiers_start'
  | 'online_qualifiers_end'
  | 'offline_finals'
  | 'award_ceremony';

export interface TimelineEventItem {
  key: TimelineEventKey;
  title: string;
  date: string;
  start_time: string;
  end_time: string;
  badge: string;
  description: string;
  display_order: number;
  visible: boolean;
}

export const DEFAULT_TIMELINE_EVENTS: TimelineEventItem[] = [
  {
    key: 'registration_opens',
    title: 'Registration Opens',
    date: '2026-12-15',
    start_time: '',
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

function isValidCalendarDate(dateStr: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

function isValidTimeOrEmpty(timeStr: string): boolean {
  if (timeStr === '') return true;
  const m = /^(\d{2}):(\d{2})$/.exec(timeStr);
  if (!m) return false;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59;
}

const timelineKeySchema = z.enum([
  'registration_opens',
  'registration_closes',
  'online_qualifiers_start',
  'online_qualifiers_end',
  'offline_finals',
  'award_ceremony',
]);

export const timelineEventSchema = z
  .object({
    key: timelineKeySchema,
    title: z.string().trim().min(2, 'Event title is required').max(120),
    date: z
      .string()
      .trim()
      .refine((v) => isValidCalendarDate(v), 'Date must be a valid YYYY-MM-DD calendar date'),
    start_time: z
      .string()
      .trim()
      .refine((v) => isValidTimeOrEmpty(v), 'Start time must be HH:MM (24-hour) or empty'),
    end_time: z
      .string()
      .trim()
      .refine((v) => isValidTimeOrEmpty(v), 'End time must be HH:MM (24-hour) or empty'),
    badge: z.string().trim().max(120).optional().default(''),
    description: z.string().trim().min(2, 'Event description is required').max(600),
    display_order: z.coerce.number().int().min(1).max(100),
    visible: z.boolean(),
  })
  .superRefine((val, ctx) => {
    if (val.start_time && val.end_time && val.end_time < val.start_time) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${val.title}: end_time cannot be earlier than start_time`,
      });
    }
  });

export const timelineUpdatePayloadSchema = z.object({
  events: z
    .array(timelineEventSchema)
    .length(DEFAULT_TIMELINE_EVENTS.length, 'All 6 timeline entries must be provided')
    .refine(
      (items) => new Set(items.map((i) => i.key)).size === DEFAULT_TIMELINE_EVENTS.length,
      'Duplicate timeline event keys are not permitted'
    ),
});

export function sortAndNormalizeTimelineEvents(raw?: unknown): TimelineEventItem[] {
  const byKey = new Map<TimelineEventKey, TimelineEventItem>();
  for (const def of DEFAULT_TIMELINE_EVENTS) {
    byKey.set(def.key, { ...def });
  }

  if (Array.isArray(raw)) {
    for (const item of raw) {
      const parsed = timelineEventSchema.safeParse(item);
      if (parsed.success) {
        const fallback = byKey.get(parsed.data.key)!;
        byKey.set(parsed.data.key, {
          ...parsed.data,
          badge: parsed.data.badge || fallback.badge,
        });
      }
    }
  }

  return Array.from(byKey.values()).sort((a, b) => {
    if (a.display_order !== b.display_order) return a.display_order - b.display_order;
    const cmpDate = a.date.localeCompare(b.date);
    if (cmpDate !== 0) return cmpDate;
    return a.start_time.localeCompare(b.start_time);
  });
}
