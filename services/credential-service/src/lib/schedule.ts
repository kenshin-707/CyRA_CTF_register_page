export type TimelineEventKey =
  | "registration_opens"
  | "registration_closes"
  | "online_qualifiers_start"
  | "online_qualifiers_end"
  | "offline_finals"
  | "award_ceremony";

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
    key: "registration_opens",
    title: "Registration Opens",
    date: "",
    start_time: "",
    end_time: "",
    badge: "Phase 00 · Enlistment",
    description: "Registration officially opens for CyRA CTF 1.0.",
    display_order: 1,
    visible: true,
  },
  {
    key: "registration_closes",
    title: "Registration Closes",
    date: "",
    start_time: "",
    end_time: "",
    badge: "Phase 01 · Enlistment Closes",
    description:
      "Final deadline for Internal and External team registrations and payment submissions.",
    display_order: 2,
    visible: true,
  },
  {
    key: "online_qualifiers_start",
    title: "Online Qualifiers Start",
    date: "",
    start_time: "",
    end_time: "",
    badge: "Round 1 · Jeopardy Begins",
    description:
      "Online Jeopardy CTF qualifiers begin featuring Web, PWN, RE, Crypto, Linux, Forensics, OSINT, Misc, and Threat Intel challenges.",
    display_order: 3,
    visible: true,
  },
  {
    key: "online_qualifiers_end",
    title: "Online Qualifiers End",
    date: "",
    start_time: "",
    end_time: "",
    badge: "Round 1 · Jeopardy Ends",
    description:
      "Online Jeopardy CTF concludes and scoreboard freezes for Round 2 finalist verification.",
    display_order: 4,
    visible: true,
  },
  {
    key: "offline_finals",
    title: "Offline Finals",
    date: "",
    start_time: "",
    end_time: "",
    badge: "Round 2 · King of the Hill",
    description:
      "Offline King of the Hill (KoTH) final round. Accommodation and meals provided for finalists.",
    display_order: 5,
    visible: true,
  },
  {
    key: "award_ceremony",
    title: "Award Ceremony",
    date: "",
    start_time: "",
    end_time: "",
    badge: "Venue: Seminar Hall",
    description:
      "Closing ceremony, Internal & External awards, certificates, and Prize Pool distribution.",
    display_order: 6,
    visible: true,
  },
];

// The only persisted dates are event_config timestamptz columns.
export const fields = {
  registration_opens: ["registration_opens_at"],
  registration_closes: ["registration_closes_at"],
  online_qualifiers_start: ["qualifiers_start_at"],
  online_qualifiers_end: ["qualifiers_end_at"],
  offline_finals: ["finals_start_at", "finals_end_at"],
  award_ceremony: ["award_ceremony_start_at", "award_ceremony_end_at"],
} as const;
type Column = (typeof fields)[TimelineEventKey][number];
export type Schedule = Partial<Record<Column, string>> & {
  timeline_events?: unknown;
  timeline_updated_at?: string | null;
};
export const zone = "Asia/Kolkata";
const parts = new Intl.DateTimeFormat("en-GB", {
  timeZone: zone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
function local(value?: string) {
  if (!value || !Number.isFinite(Date.parse(value)))
    return { date: "", time: "" };
  const p = Object.fromEntries(
    parts.formatToParts(new Date(value)).map((x) => [x.type, x.value]),
  );
  return {
    date: p.year + "-" + p.month + "-" + p.day,
    time: p.hour + ":" + p.minute,
  };
}
export function schedulePatch(items: TimelineEventItem[]) {
  const times = {} as Record<Column, string>;
  const timeline_events = items.map(
    ({ date, start_time, end_time, ...meta }) => {
      const [start, end] = fields[meta.key];
      times[start] =
        date +
        "T" +
        start_time +
        (meta.key === "registration_closes" ? ":59" : ":00") +
        "+05:30";
      if (end) times[end] = date + "T" + end_time + ":00+05:30";
      return meta;
    },
  );
  return { ...times, timeline_events };
}
export function projectedEvents(row: Schedule) {
  const metadata = Array.isArray(row.timeline_events)
    ? row.timeline_events
    : [];
  return DEFAULT_TIMELINE_EVENTS.map((def) => {
    const item = metadata.find((x) => x?.key === def.key);
    const [a, b] = fields[def.key];
    const start = local(row[a]);
    return {
      ...def,
      ...item,
      date: start.date,
      start_time: start.time,
      end_time: b ? local(row[b]).time : "",
    } as TimelineEventItem;
  }).sort((a, b) => a.display_order - b.display_order);
}
export function publicSchedule(row: Schedule) {
  const times: Schedule = {};
  for (const k of Object.values(fields).flat()) times[k] = row[k] || "";
  return {
    ...times,
    timeline_events: projectedEvents(row),
    timeline_updated_at: row.timeline_updated_at,
  };
}
export function ist(value?: string, monthOnly = false) {
  if (!value || !Number.isFinite(Date.parse(value))) return "To be announced";
  const options: Intl.DateTimeFormatOptions = monthOnly
    ? { month: "short", year: "numeric" }
    : {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      };
  return (
    new Intl.DateTimeFormat("en-IN", { ...options, timeZone: zone }).format(
      new Date(value),
    ) + (monthOnly ? "" : " IST")
  );
}
export function duration(start?: string, end?: string) {
  const n = Math.round(
    (Date.parse(end || "") - Date.parse(start || "")) / 60000,
  );
  if (!(n > 0)) return "";
  return [n >= 60 ? Math.floor(n / 60) + "h" : "", n % 60 ? (n % 60) + "m" : ""]
    .filter(Boolean)
    .join(" ");
}
export function windowState(config: Schedule, now = Date.now()) {
  const start = Date.parse(config.registration_opens_at || ""),
    end = Date.parse(config.registration_closes_at || "");
  if (!(start < end) || now < start) return "manual_closed";
  return now > end ? "deadline_reached" : "open";
}
export function labels(c: Schedule = {}) {
  const range = (a?: string, b?: string) =>
    a && b ? ist(a) + " – " + ist(b) : "To be announced";
  const session = (a?: string, b?: string) =>
    duration(a, b) ? range(a, b) + " (" + duration(a, b) + ")" : range(a, b);
  return {
    month: ist(c.qualifiers_start_at, true),
    registration: range(c.registration_opens_at, c.registration_closes_at),
    qualifiers: range(c.qualifiers_start_at, c.qualifiers_end_at),
    duration: duration(c.qualifiers_start_at, c.qualifiers_end_at),
    finals: session(c.finals_start_at, c.finals_end_at),
    awards: session(c.award_ceremony_start_at, c.award_ceremony_end_at),
  };
}
