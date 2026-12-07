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
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB client pre-compression cap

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
  award_venue: 'Convention Center',
  min_team_size: 1,
  max_team_size: 4,
  fee_per_participant_inr: 250,
  payment_qr_path: '/payment_qr.jpeg',
  payment_upi_id: 'cyra-ctf@upi',
  payment_instructions: 'Scan payment_qr.jpeg, pay ₹250 per participant, and upload your transaction ID and screenshot.',
  ctf_platform_url: null,
  contact_email: ORGANIZER_CONTACT_EMAIL,
  contact_phone: ORGANIZER_CONTACT_PHONE,
};

export const TIMELINE_EVENTS = [
  {
    title: 'Registration closes',
    dateLabel: 'January 5, 2027',
    timeLabel: '11:59 PM IST',
    badge: 'Phase 01 · Enlistment',
    description: 'Final deadline for Internal and External team registrations and payment submissions.',
  },
  {
    title: 'Online qualifiers',
    dateLabel: 'January 9 – January 10, 2027',
    timeLabel: 'January 9, 6 PM – January 10, 6 PM',
    badge: 'Round 1 · Jeopardy',
    description: '24-hour online Jeopardy CTF featuring Web, Pwn, Reverse, Crypto, Forensics, and AI/ML challenges.',
  },
  {
    title: 'Offline finals',
    dateLabel: 'January 23, 2027',
    timeLabel: '10 AM – 6 PM (Tentative)',
    badge: 'Round 2 · King of the Hill',
    description: 'On-campus King of the Hill battle at Sree Sakthi Engineering College. Accommodation and meals provided.',
  },
  {
    title: 'Award ceremony',
    dateLabel: 'January 23, 2027',
    timeLabel: '6 PM – 7 PM',
    badge: 'Venue: Convention Center',
    description: 'Closing ceremony, Internal & External awards, certificates, and ₹2,00,000+ prize distribution.',
  },
] as const;
