import crypto from 'node:crypto';
import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { resetEnvCache } from '../config/env.js';
import { createApp } from '../index.js';
import {
  HOST_COLLEGE_NAME,
  isHostCollegeName,
  isValidIndianPhoneInput,
  isValidTransactionId12,
  MAX_IMAGE_UPLOAD_BYTES,
  normalizeCollegeName,
  normalizeIndianPhoneToE164,
} from '../lib/registrationValidation.js';

describe('registration hardening rules and public validation routes', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    resetEnvCache();
  });

  it('normalizes college names and rejects Sree Sakthi variations for external teams', () => {
    expect(normalizeCollegeName('Sree-Sakthi  Engineering College, Coimbatore.')).toBe(
      'sree sakthi engineering college coimbatore'
    );
    expect(HOST_COLLEGE_NAME).toBe('Sree Sakthi Engineering College');
    expect(isHostCollegeName(HOST_COLLEGE_NAME)).toBe(true);
    expect(isHostCollegeName('  sree   sakthi engineering   college  ')).toBe(true);
    expect(isHostCollegeName('sree-sakthi.college of engineering')).toBe(true);
    expect(isHostCollegeName('PSG College of Technology')).toBe(false);
  });

  it('validates Indian +91 10-digit phones, 12-digit transaction IDs, and 2 MB upload cap', () => {
    expect(MAX_IMAGE_UPLOAD_BYTES).toBe(2 * 1024 * 1024);
    expect(isValidIndianPhoneInput('9876543210')).toBe(true);
    expect(isValidIndianPhoneInput('+919876543210')).toBe(true);
    expect(normalizeIndianPhoneToE164('9876543210')).toBe('+919876543210');
    expect(normalizeIndianPhoneToE164('+919876543210')).toBe('+919876543210');

    expect(isValidIndianPhoneInput('12345')).toBe(false);
    expect(isValidIndianPhoneInput('+91 9876543210')).toBe(false);
    expect(() => normalizeIndianPhoneToE164('98765abcde')).toThrow();

    expect(isValidTransactionId12('123456789012')).toBe(true);
    expect(isValidTransactionId12('UTR123456789')).toBe(false);
    expect(isValidTransactionId12('12345678901')).toBe(false);
  });

  it('rejects external Sree Sakthi registration, bad phone, bad transaction ID, missing consent, and >2 MB uploads with HTTP 400', async () => {
    process.env.SUPABASE_URL = 'https://example-project.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.anon.placeholder';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.service_role.placeholder';
    process.env.RESEND_API_KEY = 're_test_123456';
    process.env.EMAIL_FROM = 'CyRA CTF <ctf@example.com>';
    process.env.CREDENTIAL_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
    process.env.NODE_ENV = 'test';
    resetEnvCache();

    const app = createApp();
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

    try {
      const addr = server.address() as { port: number };
      const base = `http://127.0.0.1:${addr.port}/api/public`;

      const basePayload = {
        idempotencyKey: 'idem-hardening-test-0001',
        teamName: 'ShadowPackets',
        teamCategory: 'external' as const,
        collegeName: 'PSG College of Technology',
        transactionId: '123456789012',
        acceptedTermsAndPrivacy: true,
        participants: [
          {
            full_name: 'Aoi Takahashi',
            ctf_username: 'aoi_sec_01',
            college_name: 'PSG College of Technology',
            phone_number: '+919876543210',
            email: 'aoi@example.com',
            is_leader: true,
          },
        ],
      };

      // 1. External team using Sree Sakthi Engineering College
      const hostCollegeRes = await fetch(`${base}/registrations/init`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...basePayload,
          collegeName: 'sree-sakthi engineering college',
        }),
      });
      expect(hostCollegeRes.status).toBe(400);
      const hostBody = (await hostCollegeRes.json()) as { error: string };
      expect(hostBody.error).toMatch(/External teams cannot register using.*Sree Sakthi Engineering College/i);

      // 2. Non-12-digit transaction ID
      const badTxRes = await fetch(`${base}/registrations/init`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...basePayload,
          transactionId: 'UTR99887766',
        }),
      });
      expect(badTxRes.status).toBe(400);

      // 3. Invalid phone number
      const badPhoneRes = await fetch(`${base}/registrations/init`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...basePayload,
          participants: [{ ...basePayload.participants[0], phone_number: '98765abcde' }],
        }),
      });
      expect(badPhoneRes.status).toBe(400);

      // 4. Missing Terms & Privacy acceptance
      const noConsentRes = await fetch(`${base}/registrations/init`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...basePayload,
          acceptedTermsAndPrivacy: false,
        }),
      });
      expect(noConsentRes.status).toBe(400);

      // 5. > 2 MB multipart upload rejected by Multer
      const form = new FormData();
      form.append('documentType', 'payment_proof');
      form.append('idempotencyKey', 'idem-upload-too-large-1');
      form.append(
        'file',
        new Blob([new Uint8Array(MAX_IMAGE_UPLOAD_BYTES + 128)], { type: 'image/png' }),
        'oversized.png'
      );
      const oversizedRes = await fetch(
        `${base}/registrations/00000000-0000-4000-8000-000000000001/documents`,
        {
          method: 'POST',
          body: form,
        }
      );
      expect(oversizedRes.status).toBe(400);
      const oversizedBody = (await oversizedRes.json()) as { error: string };
      expect(oversizedBody.error).toContain('2 MB');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
