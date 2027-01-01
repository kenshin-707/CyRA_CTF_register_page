import { z } from 'zod';
import {
  ALLOWED_ID_MIME_TYPES,
  ALLOWED_PAYMENT_MIME_TYPES,
  HOST_COLLEGE_NAME,
  MAX_IMAGE_UPLOAD_BYTES,
} from './constants';
import type { ParticipantFormInput, TeamCategory } from './types';

export function normalizeCollegeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[.,\-_'’"&()/:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const HOST_COLLEGE_ALIASES = [
  normalizeCollegeName(HOST_COLLEGE_NAME),
  normalizeCollegeName('Sree Sakthi College of Engineering'),
];

export function isHostCollegeName(name: string): boolean {
  const normalized = normalizeCollegeName(name);
  if (!normalized) return false;
  return HOST_COLLEGE_ALIASES.some(
    (alias) =>
      normalized === alias ||
      normalized.startsWith(`${alias} `) ||
      normalized.includes(alias)
  );
}

/**
 * Extracts and validates a 10-digit Indian mobile number, storing consistently as `+91XXXXXXXXXX`.
 */
export function normalizeIndianPhoneDigits(raw: string): string {
  const trimmed = raw.trim();
  if (/^\+91[0-9]{10}$/.test(trimmed)) {
    return trimmed.slice(3);
  }
  return trimmed;
}

export function isValidIndianPhoneDigits(raw: string): boolean {
  const digits = normalizeIndianPhoneDigits(raw);
  return /^[0-9]{10}$/.test(digits);
}

export function formatIndianPhoneForStorage(raw: string): string {
  const digits = normalizeIndianPhoneDigits(raw);
  return `+91${digits}`;
}

export const CYRA_FLAG_REGEX = /^CyRA\{[!-~]+\}$/;

export function isValidCyraFlag(flag: string): boolean {
  return CYRA_FLAG_REGEX.test(flag);
}

export function isValidTransactionId12(raw: string): boolean {
  return /^[0-9]{12}$/.test(raw.trim());
}

export const participantSchema = z.object({
  full_name: z.string().trim().min(2, 'Full name is required (min 2 characters)'),
  ctf_username: z
    .string()
    .trim()
    .min(3, 'CTF username must be at least 3 characters')
    .max(32, 'CTF username must be at most 32 characters')
    .regex(/^[a-zA-Z0-9_-]+$/, 'Username may only contain letters, numbers, underscores, and hyphens'),
  college_name: z.string().trim().min(3, 'College name is required'),
  phone_number: z
    .string()
    .trim()
    .refine(
      (val) => isValidIndianPhoneDigits(val),
      'Phone number must be exactly 10 numeric digits (+91)'
    ),
  email: z.string().trim().email('Invalid email format.'),
});

export function validateUploadFile(
  file: File | null,
  allowedTypes: string[],
  label: string
): string | null {
  if (!file) return `${label} is required`;
  if (!allowedTypes.includes(file.type)) {
    return `${label} must be an accepted format (${allowedTypes.map((t) => t.split('/')[1].toUpperCase()).join(', ')})`;
  }
  if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
    return `${label} exceeds the 2 MB maximum upload size limit`;
  }
  return null;
}

export function validateParticipantsStep(
  participants: ParticipantFormInput[],
  teamCategory: TeamCategory = 'external',
  teamPdf = false
): string[] {
  const errors: string[] = [];
  const usernames = new Set<string>();
  const emails = new Set<string>();

  participants.forEach((p, idx) => {
    const label = idx === 0 ? 'Team Leader' : `Participant ${idx + 1}`;
    const parsed = participantSchema.safeParse(p);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        errors.push(`${label}: ${issue.message}`);
      }
    }

    if (teamCategory === 'external' && isHostCollegeName(p.college_name)) {
      errors.push(
        `${label}: External teams cannot register using "${HOST_COLLEGE_NAME}". Select Internal team or enter your external institution.`
      );
    }

    const uname = p.ctf_username.trim().toLowerCase();
    if (uname) {
      if (usernames.has(uname)) {
        errors.push(`${label}: Duplicate CTF username "${p.ctf_username.trim()}" within team`);
      }
      usernames.add(uname);
    }

    const email = p.email.trim().toLowerCase();
    if (email) {
      if (emails.has(email)) {
        errors.push(`${label}: Duplicate email "${p.email.trim()}" within team`);
      }
      emails.add(email);
    }

    const fileErr = validateUploadFile(p.college_id_file, ALLOWED_ID_MIME_TYPES, `${label} College ID`);
    if (!teamPdf && fileErr) errors.push(fileErr);
  });

  return errors;
}

export function validatePaymentStep(
  transactionId: string,
  screenshotFile: File | null,
  confirmed: boolean
): string[] {
  const errors: string[] = [];
  if (!isValidTransactionId12(transactionId)) {
    errors.push('Payment Transaction ID must be exactly 12 numeric digits');
  }
  const fileErr = validateUploadFile(
    screenshotFile,
    ALLOWED_PAYMENT_MIME_TYPES,
    'Transaction screenshot'
  );
  if (fileErr) errors.push(fileErr);
  if (!confirmed) {
    errors.push('Please accept the Terms & Conditions and Privacy Policy to submit registration');
  }
  return errors;
}
