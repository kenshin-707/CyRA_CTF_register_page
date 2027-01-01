import type { EventConfig, TimelineEventItem, TimelineEventKey } from './types';

export const FEE_PER_PARTICIPANT_INR = 200;
export const MIN_TEAM_SIZE = 1;
export const MAX_TEAM_SIZE = 4;
export const MAX_PARTICIPANT_CAPACITY = 2000;

export const HOST_COLLEGE_NAME = 'Sree Sakthi Engineering College';

export const ORGANIZER_CONTACT_EMAIL = 'contact.cyra.ctf@gmail.com';
export const ORGANIZER_CONTACT_PHONE: string = '';

export const ALLOWED_ID_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const ALLOWED_PAYMENT_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
export const MAX_IMAGE_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB strict per-image limit
export const MAX_UPLOAD_BYTES = MAX_IMAGE_UPLOAD_BYTES; // 2 MB strict upload limit

export function calculateRegistrationFee(participantCount: number): number {
  if (!Number.isInteger(participantCount) || participantCount < MIN_TEAM_SIZE || participantCount > MAX_TEAM_SIZE) {
    throw new Error(`Participant count must be between ${MIN_TEAM_SIZE} and ${MAX_TEAM_SIZE}`);
  }
  return participantCount * FEE_PER_PARTICIPANT_INR;
}

export const DEFAULT_EVENT_CONFIG: EventConfig = {
  id: 'default',
  event_name: 'CyRA CTF 1.0',
  event_year: 0,
  registration_open: false,
  registration_closes_at: '',
  qualifiers_start_at: '',
  qualifiers_end_at: '',
  finals_start_at: '',
  finals_end_at: '',
  award_ceremony_start_at: '',
  award_ceremony_end_at: '',
  award_venue: 'Seminar Hall',
  min_team_size: 1,
  max_team_size: 4,
  fee_per_participant_inr: FEE_PER_PARTICIPANT_INR,
  payment_qr_path: '/payment_qr.jpeg',
  payment_upi_id: 'cyra-ctf@upi',
  payment_instructions: 'Review the full team fee at checkout.',
  ctf_platform_url: null,
  contact_email: ORGANIZER_CONTACT_EMAIL,
  contact_phone: ORGANIZER_CONTACT_PHONE,
  discord_invite_url: '',
  student_coordinator_1_name: 'Student Coordinator 1 (Update in Admin)',
  student_coordinator_1_phone: '',
  student_coordinator_1_email: '',
  student_coordinator_2_name: 'Student Coordinator 2 (Update in Admin)',
  student_coordinator_2_phone: '',
  student_coordinator_2_email: '',
  staff_coordinator_name: 'Staff Coordinator (Update in Admin)',
  staff_coordinator_phone: '',
  staff_coordinator_email: '',
  closure_reason: 'manual_closed',
  closed_at: null,
  outgoing_emails_enabled: false,
  timeline_events: null,
  timeline_updated_at: null,
};

export interface StaticFaqItem {
  category: string;
  question: string;
  answer: string;
}

export const STATIC_RULES_AND_FAQ = {
  flag_format: 'CyRA{^[!-~]+$}',
  flag_format_regex: '^CyRA\\{[!-~]+\\}$',
  general_rules: [
    'Maintain fair play, integrity, and sportsmanship toward all participants and organizers.',
    "Do not attack, probe, or attempt to compromise the CTF platform, registration portal, or other participants' systems.",
    'Do not share flags, writeups, hints, or solutions with other teams while the competition is live.',
    'Brute-force attacks, denial-of-service (DoS/DDoS), and disruptive high-rate automated scanners against challenge infrastructure are strictly prohibited.',
    'Follow all instructions, clarifications, and announcements issued by the CyRA CTF 1.0 organizing committee.',
    'Any violation of competition rules may result in point deductions, immediate disqualification, and forfeiture of awards.',
  ],
  registration_team_rules: [
    'Teams may consist of 1 to 4 members (including the team leader). No team member may register on more than one team.',
    'Accurate participant names, college details, valid email addresses, and college ID images are required during registration.',
    'Internal college teams (Sree Sakthi Engineering College) and external teams compete in separate classification tracks and prize pools.',
    'Team captains and members are jointly responsible for keeping their assigned CTFd login credentials confidential.',
    'Flags must strictly follow the official competition format CyRA{^[!-~]+$} (regex ^CyRA\\{[!-~]+\\}$, starting with CyRA{, ending with }, containing at least one printable ASCII character from ! through ~, case-sensitive, with no spaces or control characters).',
  ],
  round1_rules: [
    'Round 1 runs online in Jeopardy format.',
    'Challenges span Web, PWN, Reverse Engineering (RE), Cryptography, Linux, Forensics, OSINT, Misc, and Threat Intelligence.',
    'Submit flags in the exact format CyRA{^[!-~]+$} (regex ^CyRA\\{[!-~]+\\}$, case-sensitive printable ASCII only, no spaces) on the CTFd platform before the round timer ends.',
    'Publicly available security tools, debuggers, disassemblers, and scripting are permitted; automated platform flooding and flag hoarding/sharing are prohibited.',
    'Top-performing teams from Round 1 qualify for the offline King of the Hill final.',
  ],
  round2_rules: [
    'Round 2 is an offline King of the Hill (KoTH) competition hosted on campus.',
    'Teams compete simultaneously to gain privileged access on target machines, plant their team marker, and hold ownership across timed scoring ticks.',
    'Only registered finalist team members present at the venue may participate on behalf of their squad.',
    "Sabotaging venue network infrastructure, physically tampering with hardware, or interfering with another team's workstation is prohibited.",
    'Final standings are decided by cumulative KoTH control points; in the event of a tie, earliest peak control / Round 1 rank breaks ties as determined by organizers.',
  ],
  scoring_tiebreaking_rules: [
    'Round 1 uses dynamic or challenge-defined point values awarded upon valid flag submission on the CTFd platform.',
    'Ties on the Jeopardy leaderboard are broken automatically by the earliest timestamp at which the tied score was achieved.',
    'Round 2 (King of the Hill) awards points periodically while a team maintains valid proof of control on a hill target.',
    'If a tie persists in Round 2, organizers resolve placement using cumulative tick tiebreakers and Round 1 qualification score.',
    'Organizer decisions on flag validity, scoring integrity, and tie-breaking are final.',
  ],
  faq_items: [
    {
      category: 'Registration',
      question: 'Who is eligible to participate in CyRA CTF 1.0?',
      answer:
        'Students from colleges and institutions may register in the External track. Students of Sree Sakthi Engineering College must register under the Internal track.',
    },
    {
      category: 'Team Formation',
      question: 'How many members can be in a team?',
      answer: 'Each team can have a minimum of 1 member (solo participation) and up to a maximum of 4 members.',
    },
    {
      category: 'Payments',
      question: 'What is the registration fee and how is it calculated?',
      answer:
        'The team pays once for all participants. Review the total at checkout.',
    },
    {
      category: 'Rounds',
      question: 'How do Round 1 and Round 2 work?',
      answer:
        'Round 1 is an online Jeopardy CTF covering Web, PWN, RE, Crypto, Linux, Forensics, OSINT, Misc, and Threat Intelligence. Qualified finalists advance to the offline King of the Hill finale.',
    },
    {
      category: 'Prizes & Certificates',
      question: 'Are certificates and prizes provided to all tracks?',
      answer:
        'Top-performing teams receive cash awards alongside certificates, and certificates are provided to participants. Internal college teams compete in their own dedicated track and separate award pool.',
    },
    {
      category: 'Accommodation & Food',
      question: 'Are accommodation and meals provided for the offline final?',
      answer:
        'Yes. Outstation finalists traveling for the offline finale receive campus accommodation arrangements, and meals are provided during the finale.',
    },
  ] satisfies StaticFaqItem[],
};

import {DEFAULT_TIMELINE_EVENTS} from '../services/credential-service/src/lib/schedule';
export {DEFAULT_TIMELINE_EVENTS};

const TIMELINE_KEY_SET = new Set<TimelineEventKey>(
  DEFAULT_TIMELINE_EVENTS.map((ev) => ev.key)
);

export function sortAndNormalizeTimelineEvents(raw?: unknown): TimelineEventItem[] {
  const byKey = new Map<TimelineEventKey, TimelineEventItem>();
  for (const def of DEFAULT_TIMELINE_EVENTS) {
    byKey.set(def.key, { ...def });
  }

  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Partial<TimelineEventItem>;
      if (!rec.key || !TIMELINE_KEY_SET.has(rec.key)) continue;
      const fallback = byKey.get(rec.key)!;
      byKey.set(rec.key, {
        key: rec.key,
        title: typeof rec.title === 'string' && rec.title.trim() ? rec.title.trim() : fallback.title,
        date:
          typeof rec.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rec.date.trim())
            ? rec.date.trim()
            : fallback.date,
        start_time:
          typeof rec.start_time === 'string' && /^(\d{2}:\d{2})?$/.test(rec.start_time.trim())
            ? rec.start_time.trim()
            : fallback.start_time,
        end_time:
          typeof rec.end_time === 'string' && /^(\d{2}:\d{2})?$/.test(rec.end_time.trim())
            ? rec.end_time.trim()
            : fallback.end_time,
        badge: typeof rec.badge === 'string' && rec.badge.trim() ? rec.badge.trim() : fallback.badge,
        description:
          typeof rec.description === 'string' && rec.description.trim()
            ? rec.description.trim()
            : fallback.description,
        display_order:
          typeof rec.display_order === 'number' && Number.isFinite(rec.display_order)
            ? Math.max(1, Math.round(rec.display_order))
            : fallback.display_order,
        visible: typeof rec.visible === 'boolean' ? rec.visible : fallback.visible,
      });
    }
  }

  return Array.from(byKey.values()).sort((a, b) => {
    if (a.display_order !== b.display_order) return a.display_order - b.display_order;
    const cmpDate = a.date.localeCompare(b.date);
    if (cmpDate !== 0) return cmpDate;
    return a.start_time.localeCompare(b.start_time);
  });
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export function formatTimelineDateLabel(dateStr: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) return dateStr;
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  const monthName = MONTH_NAMES[monthIdx];
  if (!monthName) return dateStr;
  return `${day} ${monthName} ${year}`;
}

function formatClock12h(hhmm: string): string {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return hhmm;
  const hour24 = Number(m[1]);
  const minute = Number(m[2]);
  const suffix = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return minute === 0 ? `${hour12}:00 ${suffix}` : `${hour12}:${String(minute).padStart(2, '0')} ${suffix}`;
}

export function formatTimelineEventTimeLabel(
  ev: Pick<TimelineEventItem, 'date' | 'start_time' | 'end_time'>
): string {
  const datePart = formatTimelineDateLabel(ev.date) || 'To be announced';
  const start = ev.start_time.trim();
  const end = ev.end_time.trim();
  if (start && end) {
    return `${datePart} · ${formatClock12h(start)} – ${formatClock12h(end)} IST`;
  }
  if (start) {
    return `${datePart} · ${formatClock12h(start)} IST`;
  }
  return datePart;
}

export const TIMELINE_EVENTS = DEFAULT_TIMELINE_EVENTS;
