// Test-only Apps Script runtime. The script itself runs unchanged.
import { readFileSync } from 'node:fs';
import { createHmac, createHash, randomUUID, randomBytes } from 'node:crypto';
import { runInNewContext } from 'node:vm';

export function fixture() {
  const env = {
    PDF_STORAGE_BRIDGE_URL: 'https://script.google.com/macros/s/mockDeployment/exec',
    PDF_DRIVE_ROOT_FOLDER_ID: 'fixture_root',
    PDF_STORAGE_UPLOAD_HMAC_SECRET: randomBytes(32).toString('hex'),
    PDF_STORAGE_ADMIN_HMAC_SECRET: randomBytes(32).toString('hex'),
  };
  const root = env.PDF_DRIVE_ROOT_FOLDER_ID;
  const state = {
    GOOGLE_DRIVE_ROOT_FOLDER_ID: root,
    STORAGE_BRIDGE_URL: env.PDF_STORAGE_BRIDGE_URL,
    STORAGE_UPLOAD_HMAC_SECRET: env.PDF_STORAGE_UPLOAD_HMAC_SECRET,
    STORAGE_ADMIN_HMAC_SECRET: env.PDF_STORAGE_ADMIN_HMAC_SECRET,
  };
  const files = new Map(),
    ids = new Set(),
    redirects = new Map();
  const controls = {
    files,
    env,
    fault: '',
    shared: false,
    lookups: 0,
    created: 0,
    last: null,
    calls: [],
    gets: 0,
  };
  const hash = (b) => createHash('sha256').update(b).digest();
  const props = {
    getProperties: () => ({ ...state }),
    deleteProperty: (k) => delete state[k],
    setProperties: (v) => Object.assign(state, v),
  };
  let locked = false;
  const source = ['Auth', 'Code', 'Drive']
    .map((name) =>
      readFileSync(
        new URL('../google-apps-script/pdf-storage-bridge/' + name + '.gs', import.meta.url),
        'utf8',
      ),
    )
    .join('\n');
  function restart() {
    const ctx = {
      LockService: {
        getScriptLock: () => ({
          tryLock: () => (locked ? false : (locked = true)),
          releaseLock: () => (locked = false),
        }),
      },
      PropertiesService: { getScriptProperties: () => props },
      ContentService: { MimeType: {}, createTextOutput: (s) => ({ setMimeType: () => s }) },
      Utilities: {
        getUuid: randomUUID,
        Charset: {},
        DigestAlgorithm: {},
        computeDigest: (_, s) => [...hash(s)],
        computeHmacSha256Signature: (s, k) => [...createHmac('sha256', k).update(s).digest()],
        base64Decode: (s) => Buffer.from(s, 'base64'),
        base64Encode: (b) => b.toString('base64'),
        newBlob: (b) => b,
      },
      Drive: {
        Files: {
          generateIds: ({ count }) => ({
            ids: Array.from({ length: count }, () => {
              const id = randomUUID();
              ids.add(id);
              return id;
            }),
          }),
          get(id) {
            if (id === 'root') return { id: 'home' };
            if (id === root)
              return {
                id,
                parents: ['home'],
                ownedByMe: true,
                shared: controls.shared,
                trashed: false,
                name: 'CyRA_CTF_2027',
                mimeType: 'application/vnd.google-apps.folder',
                capabilities: { canAddChildren: true },
              };
            controls.lookups++;
            if (files.has(id)) return files.get(id);
            throw Object.assign(Error('missing'), { code: 404 });
          },
          create(resource, b) {
            if (!ids.has(resource.id) || files.has(resource.id)) throw Error('conflict');
            const meta = {
              ...resource,
              ownedByMe: true,
              shared: false,
              trashed: false,
              size: b.length,
              sha256Checksum: hash(b).toString('hex'),
            };
            files.set(resource.id, meta);
            controls.created++;
            if (controls.fault === 'create') throw Error('Drive reply lost');
            return meta;
          },
        },
      },
    };
    runInNewContext(source, ctx);
    controls.post = (body) =>
      JSON.parse(ctx.doPost({ postData: { type: 'application/json', contents: body } }));
  }
  restart();
  controls.restart = restart;
  controls.fetch = async (url, init) => {
    url = String(url);
    await new Promise((resolve) => { setImmediate(resolve); });
    if (init.method === 'GET') {
      controls.gets++;
      if (controls.fault === 'redirect') throw Error('Lost result GET');
      if (!redirects.has(url)) throw Error('unexpected redirect');
      const data = redirects.get(url);
      redirects.delete(url);
      return Response.json(data);
    }
    if (url !== env.PDF_STORAGE_BRIDGE_URL || init.method !== 'POST')
      throw Error('external call disabled');
    controls.last = init.body;
    const op = JSON.parse(init.body).operation;
    controls.calls.push(op);
    if (controls.fault === 'interrupt' && op === 'writeBoundPdf') {
      controls.fault = '';
      throw Error('connection lost before arrival');
    }
    if (controls.fault === 'missing-response' && op === 'writeBoundPdf') {
      controls.post(init.body);
      controls.fault = '';
      throw Error('response lost after creation');
    }
    if (controls.fault === 'before') throw Error('interrupted');
    const data = controls.post(init.body);
    if (controls.fault === 'after') throw Error('reply lost');
    if (controls.fault === 'tamper') data.data.size++;
    const location = 'https://script.googleusercontent.com/macros/echo?fixture=' + randomUUID();
    redirects.set(location, data);
    return new Response(null, { status: 302, headers: { location } });
  };
  return controls;
}
