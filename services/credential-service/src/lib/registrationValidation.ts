export const HOST_COLLEGE_NAME = 'Sree Sakthi Engineering College';
export const MAX_IMAGE_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB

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
 * Validates and normalizes an Indian phone number (`+91` + 10 digits) into `+91XXXXXXXXXX`.
 */
export function normalizeIndianPhoneToE164(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^(?:\+91)?([0-9]{10})$/);
  if (!match) {
    throw new Error('Phone number must be exactly 10 numeric digits with +91 country code');
  }
  return `+91${match[1]}`;
}

export function isValidIndianPhoneInput(raw: string): boolean {
  return /^(?:\+91)?[0-9]{10}$/.test(raw.trim());
}

export function isValidTransactionId12(raw: string): boolean {
  return /^[0-9]{12}$/.test(raw.trim());
}
