import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decryptPassword, encryptPassword, generateSecurePassword } from '../security/crypto.js';

describe('credential-service crypto security', () => {
  const keyV1 = crypto.randomBytes(32);
  const keyV2 = crypto.randomBytes(32);
  const keyMap = { v1: keyV1, v2: keyV2 };

  it('generates cryptographically random passwords with all required character classes', () => {
    const passwords = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const pw = generateSecurePassword(16);
      expect(pw).toHaveLength(16);
      expect(pw).toMatch(/[A-Z]/);
      expect(pw).toMatch(/[a-z]/);
      expect(pw).toMatch(/[0-9]/);
      expect(pw).toMatch(/[!@#$%^&*\-_=+]/);
      passwords.add(pw);
    }
    expect(passwords.size).toBe(50);
  });

  it('encrypts and decrypts with AES-256-GCM and supports key version rotation', () => {
    const secret = generateSecurePassword(20);
    const encV1 = encryptPassword(secret, keyMap, 'v1');
    expect(encV1.keyVersion).toBe('v1');
    expect(encV1.encryptedPassword.startsWith('v1:')).toBe(true);
    expect(encV1.encryptedPassword).not.toContain(secret);

    expect(decryptPassword(encV1.encryptedPassword, keyMap, 'v1')).toBe(secret);

    const encV2 = encryptPassword(secret, keyMap, 'v2');
    expect(decryptPassword(encV2.encryptedPassword, keyMap, 'v2')).toBe(secret);
    expect(encV2.encryptedPassword).not.toBe(encV1.encryptedPassword);
  });

  it('rejects tampered ciphertext or mismatched key versions', () => {
    const secret = generateSecurePassword(16);
    const enc = encryptPassword(secret, keyMap, 'v1');
    const parts = enc.encryptedPassword.split(':');
    const tampered = [parts[0], parts[1], parts[2], Buffer.from('tampered').toString('base64')].join(':');

    expect(() => decryptPassword(tampered, keyMap, 'v1')).toThrow();
    expect(() => decryptPassword(enc.encryptedPassword, keyMap, 'v2')).toThrow();
  });
});
