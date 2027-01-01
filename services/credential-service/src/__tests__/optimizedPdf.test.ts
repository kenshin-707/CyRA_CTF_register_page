import { afterEach, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import express from 'express';
import { fixture } from '../../../../scripts/pdf_drive_fixture.mjs';
import { pdf } from './pdfFixture.js';
import { inspect } from '../pdf/inspect.js';
import { pdfDriveFromEnv, hash } from '../pdf/storage.js';
import { createPdfRouter, writeBoundWithRecovery } from '../pdf/routes.js';

const db = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock('../config/supabase.js', () => ({ getSupabaseAdmin: () => db }));
vi.mock('../config/env.js', () => ({
  getEnv: () => ({ corsOrigins: ['http://127.0.0.1:5173'], uploads: { limit: 10 } }),
}));
const team = {
  teamId: randomUUID(),
  registrationReference: 'CYRA-2027-A1B2C3',
  teamName: 'Synthetic Test',
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
function setup() {
  const f = fixture();
  vi.stubGlobal('fetch', f.fetch);
  const adapter = () => pdfDriveFromEnv({ ...f.env, PDF_UPLOAD_MODE: 'preallocated' });
  return { f, adapter, store: adapter() };
}
it('enforces the five exact byte sizes, 1–4 pages and one POST per ID', async () => {
  const { f, store } = setup();
  expect(pdfDriveFromEnv(f.env).putBound).toBeUndefined();
  const ids = await store.provision!(5);
  expect(f.calls).toEqual(['provisionPdfIds']);
  for (const [i, n] of [200000, 500000, 1000000, 2000000, 2990000].entries()) {
    const pages = [1, 2, 3, 4, 2][i];
    let bytes = pdf(pages),
      pad = 0;
    for (let j = 0; j < 3; j++) {
      pad += n - bytes.length;
      bytes = pdf(pages, '', pad);
    }
    expect(bytes.length).toBe(n);
    await inspect(bytes, pages);
    await writeBoundWithRecovery(
      store,
      { ...team, teamId: randomUUID() },
      bytes,
      ids[i],
      hash(bytes),
      pages,
    );
  }
  expect(f.calls.slice(1)).toEqual(Array(5).fill('writeBoundPdf'));
  expect(f.gets).toBe(6);
  expect(f.created).toBe(5);
  expect(f.lookups).toBe(0);
}, 30000);
it('recovers interruptions, duplicate creates, ambiguous receipts and a new runtime with the same IDs', async () => {
  const { f, store, adapter } = setup();
  const ids = await store.provision!(14),
    bytes = pdf(2),
    digest = hash(bytes);
  const teams = ids.map(() => ({ ...team, teamId: randomUUID() }));
  const send = (i: number) => writeBoundWithRecovery(store, teams[i], bytes, ids[i], digest, 2);
  await Promise.all(ids.slice(0, 10).map((_, i) => send(i)));
  await Promise.all([send(1), send(1)]);
  expect(f.created).toBe(10);
  f.fault = 'interrupt';
  await send(10);
  f.fault = 'missing-response';
  await send(11);
  f.fault = 'create';
  await send(12);
  f.fault = 'redirect';
  await expect(send(13)).rejects.toThrow();
  f.fault = '';
  f.restart();
  expect(f.post(f.last).ok).toBe(false);
  expect(await adapter().inspect(teams[13], ids[13], digest)).toBe(bytes.length);
  expect(f.created).toBe(14);
  await expect(store.putBound!(teams[0], pdf(1), ids[0], digest, 2)).rejects.toThrow();
  await expect(store.putBound!(teams[1], bytes, ids[0], digest, 2)).rejects.toThrow();
  f.fault = 'tamper';
  await expect(send(1)).rejects.toThrow();
  f.fault = '';
  f.shared = true;
  await expect(send(0)).rejects.toThrow();
  expect(f.created).toBe(14);
  expect(f.calls.filter((v: string) => v === 'provisionPdfIds')).toHaveLength(1);
});
it('uses the fallback only on explicit empty stock and refuses uncertain or inconsistent grants', async () => {
  const http = globalThis.fetch;
  const { f, store } = setup();
  vi.stubEnv('CYRA_SCHEMA_MODE', 'fresh');
  const bytes = pdf(1),
    token = randomUUID();
  const order = {
    team_id: team.teamId,
    session_hash: hash('a'.repeat(64)),
    storage_target: store.target,
    storage_provider: 'drive',
    teams: {
      team_size: 1,
      registration_reference: team.registrationReference,
      team_name: team.teamName,
    },
    paid_at: 'now',
    reserved_id: null as string | null,
  };
  const q = {
    select: () => q,
    eq: () => q,
    abortSignal: () => q,
    single: async () => ({ data: order }),
  };
  db.from.mockReturnValue(q);
  let grant: any = null;
  db.rpc.mockImplementation((name, args) => ({
    abortSignal: async () => {
      if (name === 'pdf_begin_bound') return { data: grant };
      if (name === 'pdf_bind_storage') {
        order.reserved_id = args.p_file;
        return { data: args.p_file };
      }
      if (name === 'pdf_transfer' && args.p_file === order.reserved_id) return { data: token };
      throw Error();
    },
  }));
  const app = express();
  app.use(createPdfRouter(store));
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const send = async () => {
      const form = new FormData();
      form.append(
        'pdf',
        new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }),
        'test.pdf',
      );
      const res = await http('http://127.0.0.1:' + server.address().port + '/upload', {
        method: 'POST',
        body: form,
        headers: { Origin: 'http://127.0.0.1:5173', 'X-Pdf-Session': 'a'.repeat(64) },
      });
      return res.status;
    };
    expect(await send()).toBe(429);
    grant = { token, file: null, empty: false };
    expect(await send()).toBe(409);
    expect(f.calls).toEqual([]);
    grant.empty = true;
    expect(await send()).toBe(200);
    expect(f.calls).toEqual(['pdfHealth', 'reservePdfId', 'writePdf']);
    expect(await send()).toBe(409);
    expect(f.calls).toHaveLength(3);
    grant = { token, file: order.reserved_id, empty: false };
    expect(await send()).toBe(200);
    expect(f.calls.at(-1)).toBe('writeBoundPdf');
    expect(f.created).toBe(1);
  } finally {
    server.close();
  }
}, 30000);
