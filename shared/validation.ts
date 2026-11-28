import { z } from 'zod';
import {
  ALLOWED_ID_MIME_TYPES,
  ALLOWED_PAYMENT_MIME_TYPES,
  MAX_UPLOAD_BYTES,
} from './constants';
import type { ParticipantFormInput } from './types';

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
    .regex(/^[+]?[0-9\s-]{10,15}$/, 'Enter a valid 10–15 digit phone number'),
  email: z.string().trim().email('Enter a valid email address'),
});

export function validateUploadFile(file: File | null, allowedTypes: string[], label: string): string | null {
  if (!file) return `${label} is required`;
  if (!allowedTypes.includes(file.type)) {
    return `${label} must be an accepted format (${allowedTypes.map((t) => t.split('/')[1].toUpperCase()).join(', ')})`;
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return `${label} exceeds the 5 MB file size limit`;
  }
  return null;
}

export function validateParticipantsStep(participants: ParticipantFormInput[]): string[] {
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

    const uname = p.ctf_username.trim().toLowerCase();
    if (uname) {
      if (usernames.has(uname)) {
        errors.push(`${label}: Duplicate CTF username "${p.ctf_username}" within team`);
      }
      usernames.add(uname);
    }

    const email = p.email.trim().toLowerCase();
    if (email) {
      if (emails.has(email)) {
        errors.push(`${label}: Duplicate email "${p.email}" within team`);
      }
      emails.add(email);
    }

    const fileErr = validateUploadFile(p.college_id_file, ALLOWED_ID_MIME_TYPES, `${label} College ID`);
    if (fileErr) errors.push(fileErr);
  });

  return errors;
}

export function validatePaymentStep(transactionId: string, screenshotFile: File | null, confirmed: boolean): string[] {
  const errors: string[] = [];
  if (transactionId.trim().length < 5) {
    errors.push('Valid payment Transaction ID / UTR is required (min 5 characters)');
  }
  const fileErr = validateUploadFile(screenshotFile, ALLOWED_PAYMENT_MIME_TYPES, 'Transaction screenshot');
  if (fileErr) errors.push(fileErr);
  if (!confirmed) {
    errors.push('Please confirm that all registration and payment details are accurate');
  }
  return errors;
}
