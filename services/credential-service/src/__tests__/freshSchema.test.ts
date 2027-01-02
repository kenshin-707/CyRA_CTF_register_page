import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { expect, it, vi } from 'vitest';
import { loadEnv, resetEnvCache } from '../config/env.js';

const db = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock('../config/supabase.js', () => ({ getSupabaseAdmin: () => db }));
const env = {
  CYRA_SCHEMA_MODE: 'fresh',
  NODE_ENV: 'test',
  SUPABASE_URL: 'http://127.0.0.1:54321',
  SUPABASE_SERVICE_ROLE_KEY: 'fixture'.repeat(4),
  SUPABASE_ANON_KEY: 'anon'.repeat(6),
  CREDENTIAL_ENCRYPTION_KEY: 'a'.repeat(64),
  PDF_STORAGE_UPLOAD_HMAC_SECRET: 'b'.repeat(64),
  PDF_STORAGE_ADMIN_HMAC_SECRET: 'c'.repeat(64),
  PDF_DRIVE_ROOT_FOLDER_ID: 'offline_root',
  PDF_STORAGE_BRIDGE_URL: 'https://script.google.com/macros/s/offline_only/exec',
  CORS_ORIGIN: 'http://localhost:5173',
};
it('isolates the gateway and legacy writes while allowing paid PDF status', async () => {
  expect(() => loadEnv({ ...env, UPLOAD_MAX_CONCURRENT_REQUESTS: '11' })).toThrow();
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  const { createApp } = await import('../index.js');
  resetEnvCache();
  const server = createApp().listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const post = (path: string, origin = env.CORS_ORIGIN) =>
      fetch('http://127.0.0.1:' + (server.address() as AddressInfo).port + '/api/' + path, {
        method: 'POST',
        headers: { origin, 'X-Pdf-Session': 'a'.repeat(64), 'Content-Type': 'application/json' },
        body: JSON.stringify({ paid: true, scenario: 'success' }),
      });
    for (const path of [
      'pdf/pay',
      'admin/event-config/toggle-registration',
      'admin/event-config/toggle-outgoing-emails',
      'emails/process-queue',
      'prelaunch/access',
      'prelaunch/dashboard',
      'prelaunch/pdf/pay',
      'prelaunch/pdf/upload',
      'public/registrations/init',
      'admin/reservations',
      'admin/teams/abc/confirm-payment',
      'credentials/generate',
      'credentials/send-emails',
      'emails/acknowledgement',
    ])
      expect((await post(path)).status).toBe(404);
    expect((await post('pdf/admin')).status).toBe(401);
    expect((await post('pdf/status', 'https://other.invalid')).status).toBe(403);
    expect(db.from).not.toHaveBeenCalled();
    const order = {
      teams: { team_size: 1, registration_reference: 'fixture' },
      amount: 200,
      paid_at: null as string | null,
    };
    const query = { abortSignal: () => query, select: () => query, eq: () => query, single: async () => ({ data: order }) };
    db.from.mockReturnValue(query);
    expect((await (await post('pdf/status')).json()).status).toBe('pending');
    expect((await post('pdf/upload')).status).toBe(409);
    expect((await (await post('pdf/finish')).json()).status).toBe('pending');
    order.paid_at = 'confirmed';
    expect((await (await post('pdf/status')).json()).status).toBe('paid');
    expect(db.rpc).not.toHaveBeenCalled();

    // Canonical /register/payment/* endpoints
    const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
    const initClosed = await fetch(base + '/register/payment/initiate', {
      method: 'POST',
      headers: { origin: env.CORS_ORIGIN, 'X-Pdf-Session': 'a'.repeat(64), 'Content-Type': 'application/json' },
      body: JSON.stringify({ paid: true }),
    });
    expect(initClosed.status).toBe(503);
    expect((await initClosed.json()).integration).toBe('pending');
    const canonicalStatus = await fetch(base + '/register/payment/status', {
      method: 'GET',
      headers: { origin: env.CORS_ORIGIN, 'X-Pdf-Session': 'a'.repeat(64) },
    });
    expect(canonicalStatus.status).toBe(200);
    expect((await canonicalStatus.json()).status).toBe('paid');
    const crossOriginStatus = await fetch(base + '/register/payment/status', {
      method: 'GET',
      headers: { origin: 'https://other.invalid', 'X-Pdf-Session': 'a'.repeat(64) },
    });
    expect(crossOriginStatus.status).toBe(403);
    const cbGet = await fetch(base + '/register/payment/callback');
    expect(cbGet.status).toBe(200);
    expect((await cbGet.json()).integration).toBe('pending');
    const cbPost = await fetch(base + '/register/payment/callback', { method: 'POST', body: '{}' });
    expect(cbPost.status).toBe(503);
  } finally {
    server.close();
    resetEnvCache();
    vi.unstubAllEnvs();
  }
});

it('rejects missing mode, legacy mode, and shared signing and encryption keys', () => {
  for (const mode of [undefined,'legacy']) expect(()=>loadEnv({...env,CYRA_SCHEMA_MODE:mode})).toThrow();
  expect(()=>loadEnv({...env,PDF_STORAGE_ADMIN_HMAC_SECRET:env.CREDENTIAL_ENCRYPTION_KEY})).toThrow();
});
it('checks identity and assigned role for PDF actions',async()=>{
 for(const [k,v] of Object.entries(env))vi.stubEnv(k,v);
 const {validateIdentity}=await import('../security/auth.js');
 const user={id:'id',email:'operator@example.invalid'};
 const profile={...user,is_active:true,role:'admin' as const,full_name:'Operator',created_at:''};
 try{
 expect(()=>validateIdentity({...profile,role:'reviewer'},user,['admin'])).toThrow();
 expect(()=>validateIdentity({...profile,is_active:false},user,['admin'])).toThrow();
 expect(validateIdentity(profile,user,['admin']).id).toBe(user.id);
 expect(()=>validateIdentity(profile,{...user,email:'other@example.invalid'},['admin'])).toThrow();
 }finally{resetEnvCache();vi.unstubAllEnvs()}
});

it('isolates previews and never falls back to the prior hosted database key', () => {
  const hosted = { ...env, VERCEL_ENV: 'production' };
  expect(() => loadEnv(hosted)).toThrow();
  const key = 'fresh'.repeat(6);
  const current = { ...hosted, CYRA_FRESH_SERVICE_ROLE_KEY: key };
  expect(loadEnv(current).supabaseServiceRoleKey).toBe(key);
  expect(() => loadEnv({ ...current, VERCEL_ENV: 'preview' })).toThrow();
  expect(loadEnv(env).supabaseServiceRoleKey).toBe(env.SUPABASE_SERVICE_ROLE_KEY);
});
