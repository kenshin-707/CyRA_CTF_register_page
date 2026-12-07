import crypto from 'node:crypto';
import http from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetEnvCache } from '../config/env.js';
import { sendResendEmail } from '../email/resendClient.js';
import { createApp } from '../index.js';
import { canonicalJsonStringify, signAppsScriptRequest } from '../lib/appsScriptAuth.js';
import {
  createTeamFolderViaAppsScript,
  getDocumentBinaryViaAppsScript,
  replaceDocumentViaAppsScript,
  uploadParticipantIdViaAppsScript,
} from '../services/googleAppsScriptService.js';

describe('Apps Script authentication, bridge client, and admin endpoint protection', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    resetEnvCache();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('produces identical canonical digests regardless of key insertion order and verifies HMAC signature', () => {
    const secret = 'test-shared-secret-with-at-least-32-chars';
    const a = signAppsScriptRequest({
      operation: 'uploadParticipantID',
      payload: { teamId: 't1', participantId: 'p1', nested: { z: 1, a: 2 } },
      sharedSecret: secret,
      timestamp: 1700000000000,
      requestId: 'req-12345678',
    });
    const b = signAppsScriptRequest({
      operation: 'uploadParticipantID',
      payload: { nested: { a: 2, z: 1 }, participantId: 'p1', teamId: 't1' },
      sharedSecret: secret,
      timestamp: 1700000000000,
      requestId: 'req-12345678',
    });

    expect(canonicalJsonStringify(a.payload)).toBe(canonicalJsonStringify(b.payload));
    expect(a.payloadHash).toBe(b.payloadHash);
    expect(a.signature).toBe(b.signature);

    const expectedHmac = crypto
      .createHmac('sha256', secret)
      .update(`${a.timestamp}.${a.requestId}.${a.operation}.${a.payloadHash}`, 'utf8')
      .digest('hex');
    expect(a.signature).toBe(expectedHmac);
  });

  it('executes signed Apps Script folder, upload, retrieve, replace, and retry operations cleanly', async () => {
    process.env.SUPABASE_URL = 'https://example-project.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.anon.placeholder';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.service_role.placeholder';
    process.env.RESEND_API_KEY = 're_test_123456';
    process.env.EMAIL_FROM = 'CyRA CTF <ctf@example.com>';
    process.env.CREDENTIAL_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
    process.env.APPS_SCRIPT_WEB_APP_URL = 'https://script.google.com/macros/s/test-deploy/exec';
    process.env.APPS_SCRIPT_SHARED_SECRET = '0123456789abcdef0123456789abcdef';
    resetEnvCache();

    let callCount = 0;
    const fetchMock = vi.fn(async (_url: unknown, init?: RequestInit) => {
      callCount += 1;
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        operation: string;
        requestId: string;
        signature: string;
      };
      expect(body.signature).toMatch(/^[0-9a-f]{64}$/);

      // Simulate transient 503 on first createTeamFolder attempt to test safe retry with new requestId
      if (body.operation === 'createTeamFolder' && callCount === 1) {
        return new Response(
          JSON.stringify({ ok: false, statusCode: 503, error: 'Transient error' }),
          { status: 503 }
        );
      }

      if (body.operation === 'createTeamFolder') {
        return new Response(
          JSON.stringify({
            ok: true,
            statusCode: 200,
            requestId: body.requestId,
            data: {
              folderId: 'fld_team_1',
              rootFolderId: 'fld_root',
              teamFolderName: 'CYRA-2027-TEST_12345678',
              participantIdsTeamFolderId: 'fld_part_team',
              paymentProofsTeamFolderId: 'fld_pay_team',
              additionalDocsTeamFolderId: 'fld_add_team',
            },
          }),
          { status: 200 }
        );
      }

      if (body.operation === 'uploadParticipantID') {
        return new Response(
          JSON.stringify({
            ok: true,
            statusCode: 200,
            requestId: body.requestId,
            data: {
              fileId: 'drv_file_id_1',
              fileName: 'college_id.png',
              mimeType: 'image/png',
              fileSize: 10,
              createdAt: new Date().toISOString(),
              parentFolderId: 'fld_part_1',
              uploadStatus: 'uploaded',
            },
          }),
          { status: 200 }
        );
      }

      if (body.operation === 'getDocument') {
        return new Response(
          JSON.stringify({
            ok: true,
            statusCode: 200,
            requestId: body.requestId,
            data: {
              fileId: 'drv_file_id_1',
              fileName: 'college_id.png',
              mimeType: 'image/png',
              fileSize: 5,
              createdAt: new Date().toISOString(),
              parentFolderId: 'fld_part_1',
              base64Content: Buffer.from('hello').toString('base64'),
            },
          }),
          { status: 200 }
        );
      }

      if (body.operation === 'replaceDocument') {
        return new Response(
          JSON.stringify({
            ok: true,
            statusCode: 200,
            requestId: body.requestId,
            data: {
              archivedFileId: 'drv_file_id_1',
              archivedFolderId: 'fld_archive',
              replacementReason: 'Blurry ID',
              newDocument: {
                fileId: 'drv_file_id_2',
                fileName: 'college_id.png',
                mimeType: 'image/png',
                fileSize: 8,
                createdAt: new Date().toISOString(),
                parentFolderId: 'fld_part_1',
              },
            },
          }),
          { status: 200 }
        );
      }

      throw new Error(`Unexpected op ${body.operation}`);
    });

    vi.stubGlobal('fetch', fetchMock);

    const folders = await createTeamFolderViaAppsScript({
      teamId: '12345678-1111-2222-3333-444455556666',
      registrationReference: 'CYRA-2027-TEST',
    });
    expect(folders.folderId).toBe('fld_team_1');
    expect(callCount).toBe(2); // 1 transient failure + 1 succeeded retry

    const uploaded = await uploadParticipantIdViaAppsScript({
      teamId: '12345678-1111-2222-3333-444455556666',
      registrationReference: 'CYRA-2027-TEST',
      participantId: 'part-1',
      participantOrder: 1,
      mimeType: 'image/png',
      originalFileName: 'id.png',
      buffer: Buffer.from('12345'),
      idempotencyKey: 'idem-key-123',
    });
    expect(uploaded.fileId).toBe('drv_file_id_1');

    const downloaded = await getDocumentBinaryViaAppsScript('drv_file_id_1');
    expect(downloaded.buffer.toString('utf8')).toBe('hello');

    const replaced = await replaceDocumentViaAppsScript({
      existingFileId: 'drv_file_id_1',
      teamId: '12345678-1111-2222-3333-444455556666',
      registrationReference: 'CYRA-2027-TEST',
      participantId: 'part-1',
      participantOrder: 1,
      documentType: 'college_id',
      mimeType: 'image/png',
      originalFileName: 'id_v2.png',
      buffer: Buffer.from('newbytes'),
      idempotencyKey: 'idem-replace-1',
      reason: 'Blurry ID',
    });
    expect(replaced.archivedFileId).toBe('drv_file_id_1');
    expect(replaced.newDocument.fileId).toBe('drv_file_id_2');
  });

  it('rejects unauthenticated requests to admin document endpoints with 401', async () => {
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
      const res = await fetch(`http://127.0.0.1:${addr.port}/api/admin/documents/00000000-0000-4000-8000-000000000001/content`);
      expect(res.status).toBe(401);

      const listRes = await fetch(`http://127.0.0.1:${addr.port}/api/admin/documents`);
      expect(listRes.status).toBe(401);

      const revealRes = await fetch(`http://127.0.0.1:${addr.port}/api/credentials/reveal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminPassword: 'not-authenticated' }),
      });
      expect(revealRes.status).toBe(401);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('routes sendResendEmail via signed Email Apps Script relay when EMAIL_APPS_SCRIPT_WEB_APP_URL is configured', async () => {
    process.env.SUPABASE_URL = 'https://example-project.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.anon.placeholder';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.service_role.placeholder';
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;
    process.env.EMAIL_APPS_SCRIPT_WEB_APP_URL = 'https://script.google.com/macros/s/email_relay_1/exec';
    process.env.EMAIL_APPS_SCRIPT_SHARED_SECRET = 'email-relay-secret-with-at-least-32-chars';
    process.env.EMAIL_REPLY_TO = 'contact.cyra.ctf@gmail.com';
    process.env.CREDENTIAL_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
    process.env.NODE_ENV = 'test';
    resetEnvCache();

    let capturedUrl = '';
    let capturedBody: {
      operation?: string;
      signature?: string;
      payload?: {
        to?: string;
        subject?: string;
        replyTo?: string;
        senderName?: string;
        idempotencyKey?: string;
      };
    } = {};

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      capturedUrl = String(input);
      capturedBody = JSON.parse(String(init?.body ?? '{}'));
      return new Response(
        JSON.stringify({
          ok: true,
          statusCode: 200,
          data: {
            sent: true,
            messageId: 'gas-mail:idem-mail-1',
            remainingDailyQuota: 99,
          },
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await sendResendEmail({
      to: 'participant@example.com',
      content: {
        subject: 'CyRA CTF 1.0 Confirmation',
        text: 'Hello participant',
        html: '<p>Hello participant</p>',
      },
      idempotencyKey: 'idem-mail-1',
    });

    expect(result).toEqual({
      success: true,
      messageId: 'gas-mail:idem-mail-1',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(capturedUrl).toBe('https://script.google.com/macros/s/email_relay_1/exec');
    expect(capturedBody.operation).toBe('sendEmail');
    expect(capturedBody.signature).toMatch(/^[0-9a-f]{64}$/);
    expect(capturedBody.payload).toMatchObject({
      to: 'participant@example.com',
      subject: 'CyRA CTF 1.0 Confirmation',
      replyTo: 'contact.cyra.ctf@gmail.com',
      senderName: 'CyRA CTF 1.0',
      idempotencyKey: 'idem-mail-1',
    });
  });
});
