import crypto from 'node:crypto';

const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%^&*-_=+';
const ALL_CHARS = UPPER + LOWER + DIGITS + SYMBOLS;

/**
 * Generates a cryptographically secure random password with guaranteed character class diversity.
 * Completely independent of username, name, phone, email, or any personal information.
 */
export function generateSecurePassword(length = 16): string {
  if (length < 12) {
    throw new Error('Password length must be at least 12 characters');
  }

  const chars: string[] = [
    UPPER[crypto.randomInt(UPPER.length)],
    UPPER[crypto.randomInt(UPPER.length)],
    LOWER[crypto.randomInt(LOWER.length)],
    LOWER[crypto.randomInt(LOWER.length)],
    DIGITS[crypto.randomInt(DIGITS.length)],
    DIGITS[crypto.randomInt(DIGITS.length)],
    SYMBOLS[crypto.randomInt(SYMBOLS.length)],
    SYMBOLS[crypto.randomInt(SYMBOLS.length)],
  ];

  while (chars.length < length) {
    chars.push(ALL_CHARS[crypto.randomInt(ALL_CHARS.length)]);
  }

  // Cryptographic Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  return chars.join('');
}

export interface EncryptedCredentialPayload {
  encryptedPassword: string;
  keyVersion: string;
}

/**
 * Encrypts a plaintext credential password using AES-256-GCM authenticated encryption.
 * Stored format: `<version>:<iv_b64>:<auth_tag_b64>:<ciphertext_b64>`
 */
export function encryptPassword(
  plaintext: string,
  encryptionKeys: Record<string, Buffer>,
  activeKeyVersion: string
): EncryptedCredentialPayload {
  const key = encryptionKeys[activeKeyVersion];
  if (!key || key.length !== 32) {
    throw new Error(`Missing or invalid 32-byte encryption key for version "${activeKeyVersion}"`);
  }

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(`cyra-ctf-cred:${activeKeyVersion}`, 'utf8'));

  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    encryptedPassword: [
      activeKeyVersion,
      iv.toString('base64'),
      authTag.toString('base64'),
      ciphertext.toString('base64'),
    ].join(':'),
    keyVersion: activeKeyVersion,
  };
}

/**
 * Decrypts an AES-256-GCM encrypted password payload using the matching key version.
 */
export function decryptPassword(
  encryptedPayload: string,
  encryptionKeys: Record<string, Buffer>,
  expectedKeyVersion?: string
): string {
  const parts = encryptedPayload.split(':');
  if (parts.length !== 4) {
    throw new Error('Malformed encrypted credential payload');
  }

  const [version, ivB64, tagB64, cipherB64] = parts;
  if (expectedKeyVersion && version !== expectedKeyVersion) {
    throw new Error(`Key version mismatch: expected ${expectedKeyVersion}, got ${version}`);
  }

  const key = encryptionKeys[version];
  if (!key || key.length !== 32) {
    throw new Error(`Decryption key not available for version "${version}"`);
  }

  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(tagB64, 'base64');
  const ciphertext = Buffer.from(cipherB64, 'base64');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(`cyra-ctf-cred:${version}`, 'utf8'));
  decipher.setAuthTag(authTag);

  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plaintext.toString('utf8');
}
