import type { EventConfig } from './types';

export const FEE_PER_PARTICIPANT_INR = 250;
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
  id: 'default-2027',
  event_name: 'CyRA CTF 1.0',
  event_year: 2027,
  registration_open: true,
  registration_closes_at: '2027-01-05T23:59:59+05:30',
  qualifiers_start_at: '2027-01-09T18:00:00+05:30',
  qualifiers_end_at: '2027-01-10T18:00:00+05:30',
  finals_start_at: '2027-01-23T10:00:00+05:30',
  finals_end_at: '2027-01-23T18:00:00+05:30',
  award_ceremony_start_at: '2027-01-23T18:00:00+05:30',
  award_ceremony_end_at: '2027-01-23T19:00:00+05:30',
  award_venue: 'Seminar Hall',
  min_team_size: 1,
  max_team_size: 4,
  fee_per_participant_inr: 250,
  payment_qr_path: '/payment_qr.jpeg',
  payment_upi_id: 'cyra-ctf@upi',
  payment_instructions: 'Scan payment_qr.jpeg, pay ₹250 per participant, and upload your transaction ID and screenshot.',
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
  closure_reason: 'open',
  closed_at: null,
  outgoing_emails_enabled: false,
};

export interface StaticFaqItem {
  category: string;
  question: string;
  answer: string;
}

export const STATIC_RULES_AND_FAQ = {
  flag_format: 'CyRA{...}',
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
    'Flags must match the official competition flag format unless an individual challenge states otherwise.',
  ],
  round1_rules: [
    'Round 1 runs online for 24 hours (January 9, 2027 6:00 PM IST – January 10, 2027 6:00 PM IST) in Jeopardy format.',
    'Challenges span Web, PWN, Reverse Engineering (RE), Cryptography, Linux, Forensics, OSINT, Misc, and Threat Intelligence.',
    'Submit flags exactly in the announced format on the CTFd platform before the round timer ends.',
    'Publicly available security tools, debuggers, disassemblers, and scripting are permitted; automated platform flooding and flag hoarding/sharing are prohibited.',
    'Top-performing teams from Round 1 qualify for the offline King of the Hill final.',
  ],
  round2_rules: [
    'Round 2 is an offline King of the Hill (KoTH) competition hosted on campus on January 23, 2027.',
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
        'The fee is ₹250 per participant, so total team fees range from ₹250 (1 member) to ₹1,000 (4 members), paid once per team before completing registration.',
    },
    {
      category: 'Rounds',
      question: 'How do Round 1 and Round 2 work?',
      answer:
        'Round 1 is a 24-hour online Jeopardy CTF (Jan 9–10, 2027) covering Web, PWN, RE, Crypto, Linux, Forensics, OSINT, Misc, and Threat Intelligence. Qualified finalists advance to the offline King of the Hill finale on January 23, 2027.',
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

export const TIMELINE_EVENTS = [
  {
    title: 'Registration closes',
    dateLabel: 'January 5, 2027',
    timeLabel: 'January 5, 2027 · 11:59 PM IST',
    badge: 'Phase 01 · Enlistment',
    description: 'Final deadline (January 5, 2027) for Internal and External team registrations and payment submissions.',
  },
  {
    title: 'Online qualifiers',
    dateLabel: 'January 9 – January 10, 2027',
    timeLabel: 'January 9, 6 PM – January 10, 6 PM',
    badge: 'Round 1 · Jeopardy',
    description:
      '24-hour online Jeopardy CTF featuring Web, PWN, RE, Crypto, Linux, Forensics, OSINT, Misc, and Threat Intel challenges.',
  },
  {
    title: 'Offline finals',
    dateLabel: 'January 23, 2027',
    timeLabel: 'January 23, 2027 · 10 AM – 6 PM (Tentative)',
    badge: 'Round 2 · King of the Hill',
    description: 'Offline King of the Hill (KoTH) final round. Accommodation and meals provided for finalists.',
  },
  {
    title: 'Award ceremony',
    dateLabel: 'January 23, 2027',
    timeLabel: 'January 23, 2027 · 6 PM – 7 PM',
    badge: 'Venue: Seminar Hall',
    description: 'Closing ceremony, Internal & External awards, certificates, and Prize Pool distribution.',
  },
] as const;
