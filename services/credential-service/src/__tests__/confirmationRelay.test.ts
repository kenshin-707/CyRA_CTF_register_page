import { it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash, createHmac } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { signAppsScriptRequest } from '../lib/appsScriptAuth.js';
import { deliveryKey, relay } from '../email/relay.js';
import { dispatch } from '../services/emailQueueService.js';
import { loadEnv } from '../config/env.js';

const config = { url: 'https://script.google.com/macros/s/mail_fixture/exec', secret: 'f'.repeat(64) };
const script = readFileSync(
  new URL('../../../../google-apps-script/email-relay/Code.gs', import.meta.url),
  'utf8',
);
const job = {
  id: 'fixture',
  token: 'opaque',
  key: 'confirmation-one',
  team: {
    to: 'leader@example.invalid',
    names: ['First', 'Second'],
    size: 2,
    team_name: 'Sample',
    registration_reference: 'REF-1',
  },
  event: {
    event_name: 'Offline',
    discord_invite_url: 'https://discord.gg/example',
    registration_opens_at: '2030-01-01T00:00Z',
    registration_closes_at: '2030-01-02T00:00Z',
    qualifiers_start_at: '2030-01-03T00:00Z',
    qualifiers_end_at: '2030-01-04T00:00Z',
    finals_start_at: '2030-01-05T00:00Z',
    finals_end_at: '2030-01-05T02:00Z',
    award_ceremony_start_at: '2030-01-05T02:00Z',
    award_ceremony_end_at: '2030-01-05T03:00Z',
  },
};
function fixture() {
  const props = new Map([['EMAIL_APPS_SCRIPT_SHARED_SECRET', config.secret]]);
  const state = { quota: 100, locked: false, throwSend: false, sends: [] as unknown[][] };
  const ctx: any = {
    Session: { getEffectiveUser: () => ({ getEmail: () => 'contact.cyra.ctf@gmail.com' }) },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => props.get(k),
        setProperty: (k: string, v: string) => props.set(k, v),
      }),
    },
    LockService: { getScriptLock: () => ({ tryLock: () => !state.locked, releaseLock: () => {} }) },
    Utilities: {
      DigestAlgorithm: {},
      Charset: {},
      computeDigest: (_: unknown, v: string) => createHash('sha256').update(v).digest(),
      computeHmacSha256Signature: (v: string, k: string) => createHmac('sha256', k).update(v).digest(),
    },
    MailApp: {
      getRemainingDailyQuota: () => state.quota,
      sendEmail: (...args: any[]) => {
        state.sends.push(args);
        if (state.throwSend) throw Error('ambiguous');
      },
    },
    ContentService: { MimeType: {}, createTextOutput: (s: string) => ({ setMimeType: () => s }) },
  };
  runInNewContext(script, ctx);
  const post = (body: string) => ctx.doPost({ postData: { contents: body } });
  const fetcher = vi.fn(
    async (_: unknown, init: any) =>
      new Response(post(init.body), { headers: { 'content-type': 'application/json' } }),
  );
  vi.stubGlobal('fetch', fetcher);
  return { ctx, props, state, post, fetcher };
}
afterEach(() => vi.unstubAllGlobals());
it('requires independent mail keys, valid limits and explicit provider', () => {
  const env = {
    CYRA_SCHEMA_MODE: 'fresh',
    SUPABASE_URL: 'https://example.invalid',
    SUPABASE_ANON_KEY: 'a'.repeat(23),
    SUPABASE_SERVICE_ROLE_KEY: 'b'.repeat(23),
    CREDENTIAL_ENCRYPTION_KEY: 'a'.repeat(64),
  };
  expect(loadEnv(env).mailRelay).toBeUndefined();
  expect(loadEnv(env).emailDailyLimit).toBe(95);
  expect(() => loadEnv({ ...env, EMAIL_DAILY_LIMIT: '96' })).toThrow();
  expect(() =>
    loadEnv({
      ...env,
      EMAIL_PROVIDER: 'apps_script',
      EMAIL_APPS_SCRIPT_URL: config.url,
      EMAIL_APPS_SCRIPT_SHARED_SECRET: config.secret,
      PDF_STORAGE_ADMIN_HMAC_SECRET: config.secret,
    }),
  ).toThrow();
});
it('checks authentication before recording replay IDs and rejects invalid receipts', async () => {
  const { post, props, fetcher } = fixture();
  const req = signAppsScriptRequest({
    operation: 'healthCheck',
    payload: { limit: 95 },
    sharedSecret: config.secret,
  });
  expect(JSON.parse(post(JSON.stringify({ ...req, signature: '0'.repeat(64) }))).statusCode).toBe(403);
  expect(props.size).toBe(1);
  expect(JSON.parse(post(JSON.stringify(req))).statusCode).toBe(200);
  expect(JSON.parse(post(JSON.stringify(req))).statusCode).toBe(403);
  fetcher.mockImplementationOnce(
    async (_, opts) =>
      new Response(post(opts.body).replace('"remaining":95', '"remaining":94'), {
        headers: { 'content-type': 'application/json' },
      }),
  );
  await expect(relay(config, 95)).rejects.toThrow();
});
it('sends one confirmation to one leader across concurrent jobs and restart', async () => {
  const { state, props } = fixture();
  expect(await Promise.all([dispatch(job, config, 95), dispatch(job, config, 95)])).toEqual([
    'sent',
    'sent',
  ]);
  expect(state.sends.length).toBe(1);
  const [to, subject, text, options] = state.sends[0];
  expect(to).toBe(job.team.to);
  expect(subject).toBe('CyRA registration confirmed');
  for (const part of [
    'Sample',
    'REF-1',
    'First, Second',
    'Qualifiers',
    'Finals',
    'Awards',
    'discord.gg',
  ])
    expect(text).toContain(part);
  expect(JSON.stringify(state.sends)).not.toMatch(/password|credential|attachment|cc":/i);
  expect(Object.keys(options as object).sort()).toEqual(['htmlBody', 'name']);
  const next = fixture();
  for (const [k, v] of props) next.props.set(k, v);
  expect(await dispatch(job, config, 95)).toBe('sent');
  expect(next.state.sends.length).toBe(0);
});
it('defers on Google quota or rolling 95 and resumes after expiry', async () => {
  const { state, props } = fixture();
  state.quota = 0;
  expect(await dispatch(job, config, 95)).toBe('deferred');
  state.quota = 100;
  for (let i = 0; i < 95; i++)
    expect(await dispatch({ ...job, key: String(i) }, config, 95)).toBe('sent');
  expect(await dispatch(job, config, 95)).toBe('deferred');
  expect(state.sends.length).toBe(95);
  props.set(
    'rolling',
    JSON.stringify([Date.now() - 86400001, ...JSON.parse(props.get('rolling')!).slice(1)]),
  );
  expect(await dispatch(job, config, 95)).toBe('sent');
});
it('only retries proven pre-send failures and reconciles lost replies with a lookup', async () => {
  const { state, fetcher, post } = fixture();
  state.locked = true;
  expect(await dispatch(job, config, 95)).toBe('retry');
  state.locked = false;
  fetcher.mockImplementationOnce(async (_, opts) => {
    post(opts.body);
    throw Error('interrupted');
  });
  expect(await dispatch(job, config, 95)).toBe('sent');
  expect(state.sends.length).toBe(1);
  fetcher.mockRejectedValue(new DOMException('timeout', 'TimeoutError'));
  expect(await dispatch({ ...job, key: 'other' }, config, 95)).toBe('uncertain');
  expect(fetcher.mock.calls.slice(-2).map((c) => JSON.parse(c[1].body).operation)).toEqual([
    'sendEmail',
    'healthCheck',
  ]);
});
it('retains an uncertain marker if MailApp throws and never resends', async () => {
  const { state, props } = fixture();
  state.throwSend = true;
  expect(await dispatch(job, config, 95)).toBe('uncertain');
  expect(props.get('delivery_' + deliveryKey(job.key))).toBe('uncertain');
  expect(await dispatch(job, config, 95)).toBe('uncertain');
  expect(state.sends.length).toBe(1);
});

it('accepts the time trigger only with the worker secret and honors pause before claiming', async () => {
  const native = globalThis.fetch;
  const { ctx, state, props } = fixture();
  const env = await import('../config/env.js');
  const db = await import('../config/supabase.js');
  const { emailsRouter } = await import('../routes/emails.js');
  const express = (await import('express')).default;
  const { once } = await import('node:events');
  const token = 'b'.repeat(64);
  const url = 'https://example.invalid/api/emails/tick';
  props.set('EMAIL_WORKER_URL', url);
  props.set('QUEUE_WORKER_SECRET', token);
  let headers: Record<string, string> = {};
  ctx.UrlFetchApp = {
    fetch: (dest: string, opts: any) => {
      expect(dest).toBe(url);
      expect(opts.followRedirects).toBe(false);
      expect(opts.method).toBe('post');
      headers = opts.headers;
      return { getResponseCode: () => 200 };
    },
  };
  ctx.processConfirmations();
  let enabled = false,
    available = true;
  const rpc = vi.fn(async (name: string, args: any) => {
    if (name === 'claim_confirmation') {
      const data = available ? job : null;
      available = false;
      return { data };
    }
    expect(name).toBe('finish_confirmation');
    expect(args).toEqual({ p_id: job.id, p_token: job.token, p_result: 'sent' });
    return { data: 'sent' };
  });
  vi.spyOn(env, 'getEnv').mockReturnValue({
    mailRelay: config,
    emailDailyLimit: 95,
    queueWorkerSecret: token,
  } as any);
  vi.spyOn(db, 'getSupabaseAdmin').mockReturnValue({
    rpc,
    from: () => ({
      select: () => ({ single: async () => ({ data: { outgoing_emails_enabled: enabled } }) }),
    }),
  } as any);
  const app = express();
  app.use('/api/emails', emailsRouter);
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const endpoint =
      'http://127.0.0.1:' + (server.address() as { port: number }).port + '/api/emails/tick';
    expect((await native(endpoint, { method: 'POST' })).status).toBe(403);
    const tick = () => native(endpoint, { method: 'POST', headers });
    expect((await tick()).status).toBe(200);
    expect(rpc).not.toHaveBeenCalled();
    enabled = true;
    expect((await tick()).status).toBe(200);
    expect(state.sends).toHaveLength(1);
    expect(rpc.mock.calls.map((c) => c[0])).toEqual([
      'claim_confirmation',
      'finish_confirmation',
      'claim_confirmation',
    ]);
  } finally {
    server.close();
    vi.restoreAllMocks();
  }
});
