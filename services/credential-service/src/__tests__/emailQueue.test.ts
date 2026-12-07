import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../config/env.js';

describe('email queue and Apps Script bridge configuration', () => {
  const baseEnv: NodeJS.ProcessEnv = {
    PORT: '4000',
    NODE_ENV: 'test',
    CORS_ORIGIN: 'http://localhost:5173',
    SUPABASE_URL: 'https://example-project.supabase.co',
    SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.anon.placeholder',
    SUPABASE_SERVICE_ROLE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.service_role.placeholder',
    RESEND_API_KEY: 're_test_123456',
    EMAIL_FROM: 'CyRA CTF <ctf@example.com>',
    CREDENTIAL_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
    CREDENTIAL_ENCRYPTION_KEY_VERSION: 'v1',
  };

  it('defaults EMAIL_DAILY_LIMIT to 90 and Apps Script max file bytes to 3.5 MB', () => {
    const parsed = loadEnv(baseEnv);
    expect(parsed.emailDailyLimit).toBe(90);
    expect(parsed.appsScriptMaxFileBytes).toBe(3670016);
    expect(parsed.appsScriptTimeoutMs).toBe(35000);
  });

  it('accepts APPS_SCRIPT_WEB_APP_URL, APPS_SCRIPT_SHARED_SECRET, and GOOGLE_DRIVE_ROOT_FOLDER_ID', () => {
    const parsed = loadEnv({
      ...baseEnv,
      EMAIL_DAILY_LIMIT: '90',
      QUEUE_WORKER_SECRET: 'super-long-queue-secret-123',
      APPS_SCRIPT_WEB_APP_URL: 'https://script.google.com/macros/s/abc123/exec',
      APPS_SCRIPT_SHARED_SECRET: '0123456789abcdef0123456789abcdef',
      GOOGLE_DRIVE_ROOT_FOLDER_ID: '1A2B3C4D5E_ROOT',
    });
    expect(parsed.emailDailyLimit).toBe(90);
    expect(parsed.queueWorkerSecret).toBe('super-long-queue-secret-123');
    expect(parsed.appsScriptWebAppUrl).toBe('https://script.google.com/macros/s/abc123/exec');
    expect(parsed.appsScriptSharedSecret).toBe('0123456789abcdef0123456789abcdef');
    expect(parsed.googleDriveRootFolderId).toBe('1A2B3C4D5E_ROOT');
  });

  it('allows omitting RESEND_API_KEY and EMAIL_FROM when EMAIL_APPS_SCRIPT_WEB_APP_URL is configured', () => {
    const { RESEND_API_KEY: _r, EMAIL_FROM: _f, ...withoutResend } = baseEnv;
    const parsed = loadEnv({
      ...withoutResend,
      EMAIL_APPS_SCRIPT_WEB_APP_URL: 'https://script.google.com/macros/s/email123/exec',
      EMAIL_APPS_SCRIPT_SHARED_SECRET: 'fedcba9876543210fedcba9876543210',
    });
    expect(parsed.emailAppsScriptWebAppUrl).toBe('https://script.google.com/macros/s/email123/exec');
    expect(parsed.emailAppsScriptSharedSecret).toBe('fedcba9876543210fedcba9876543210');
    expect(parsed.resendApiKey).toBeUndefined();
    expect(parsed.emailFrom).toBeUndefined();
  });

  it('rejects EMAIL_APPS_SCRIPT_WEB_APP_URL when no shared secret is available', () => {
    const { RESEND_API_KEY: _r, EMAIL_FROM: _f, ...withoutResend } = baseEnv;
    expect(() =>
      loadEnv({
        ...withoutResend,
        EMAIL_APPS_SCRIPT_WEB_APP_URL: 'https://script.google.com/macros/s/email123/exec',
      })
    ).toThrow(/EMAIL_APPS_SCRIPT_SHARED_SECRET/);
  });
});
