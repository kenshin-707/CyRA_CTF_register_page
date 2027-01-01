import { z } from "zod";

import {
  DEFAULT_TIMELINE_EVENTS,
  fields,
  schedulePatch,
  type TimelineEventItem,
  type TimelineEventKey,
} from "./schedule.js";
export {
  DEFAULT_TIMELINE_EVENTS,
  type TimelineEventItem,
  type TimelineEventKey,
};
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
  if (timeStr === "") return true;
  const m = /^(\d{2}):(\d{2})$/.exec(timeStr);
  if (!m) return false;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59;
}

const timelineKeySchema = z.enum([
  "registration_opens",
  "registration_closes",
  "online_qualifiers_start",
  "online_qualifiers_end",
  "offline_finals",
  "award_ceremony",
]);

export const timelineEventSchema = z
  .object({
    key: timelineKeySchema,
    title: z.string().trim().min(2, "Event title is required").max(120),
    date: z
      .string()
      .trim()
      .refine(
        (v) => isValidCalendarDate(v),
        "Date must be a valid YYYY-MM-DD calendar date",
      ),
    start_time: z
      .string()
      .trim()
      .refine(
        (v) => isValidTimeOrEmpty(v),
        "Start time must be HH:MM (24-hour) or empty",
      ),
    end_time: z
      .string()
      .trim()
      .refine(
        (v) => isValidTimeOrEmpty(v),
        "End time must be HH:MM (24-hour) or empty",
      ),
    badge: z.string().trim().max(120).optional().default(""),
    description: z
      .string()
      .trim()
      .min(2, "Event description is required")
      .max(600),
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

export const timelineUpdatePayloadSchema = z
  .object({
    events: z
      .array(timelineEventSchema)
      .length(
        DEFAULT_TIMELINE_EVENTS.length,
        "All 6 timeline entries must be provided",
      )
      .refine(
        (items) =>
          new Set(items.map((i) => i.key)).size ===
          DEFAULT_TIMELINE_EVENTS.length,
        "Duplicate timeline event keys are not permitted",
      ),
  })
  .superRefine(({ events }, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    if (new Set(events.map((e) => e.key)).size !== 6) return;
    for (const e of events) {
      if (!e.start_time || Boolean(e.end_time) !== Boolean(fields[e.key][1])) {
        fail(
          "Enter each milestone time and both start and end for finals and awards.",
        );
        return;
      }
    }
    const t = schedulePatch(events);
    const stamps = Object.values(fields)
      .flat()
      .map((k) => Date.parse(t[k]));
    if (
      stamps.some(
        (v, i) =>
          !Number.isFinite(v) ||
          (i > 0 && (v < stamps[i - 1] || (v === stamps[i - 1] && i !== 6))),
      )
    )
      fail(
        "Check chronological order from registration through awards. Each event must have a positive duration.",
      );
  });

export function sortAndNormalizeTimelineEvents(
  raw?: unknown,
): TimelineEventItem[] {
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
    if (a.display_order !== b.display_order)
      return a.display_order - b.display_order;
    const cmpDate = a.date.localeCompare(b.date);
    if (cmpDate !== 0) return cmpDate;
    return a.start_time.localeCompare(b.start_time);
  });
}
