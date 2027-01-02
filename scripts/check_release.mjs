// Inspect compiled artifacts with synthetic settings and a loopback-only API.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const assets = fileURLToPath(new URL('../apps/registration/dist/assets/', import.meta.url));
const js = readdirSync(assets)
  .filter((f) => f.endsWith('.js'))
  .map((f) => readFileSync(join(assets, f), 'utf8'))
  .join('\n');
assert.ok(js.includes('Before you register'));
assert.ok(!/supabase-js|VITE_SUPABASE|supabase\.co|\/auth\/v1\/|\/rest\/v1\/|\/realtime\/v1\/|ADMIN_SESSION_ENCRYPTION_KEY|refresh_token|access_token/i.test(js),'Unexpected client provider code or privileged settings');
assert.ok(js.includes('/api/auth/login') && js.includes('/api/auth/session'));
console.log('PASS cookie endpoints and no browser provider, tokens or session key names');
assert.ok(!/\/api\/prelaunch|cyra_lab|LOCAL_SYNTHETIC_ONLY|Complete Test Registration|Test registrations|Unlock test session|Recheck simulator|Local payment simulator|TEST ENVIRONMENT|registrations\/init|Recheck simulator|pdf_settle_local|CYRA_PDF_LOCAL/.test(js));
Object.assign(process.env, {
  NODE_ENV: 'production',
  VERCEL: '1',
  DOTENV_CONFIG_PATH: '/dev/null',
  CYRA_SCHEMA_MODE: 'fresh',
  CYRA_PRELAUNCH: 'LOCAL_SYNTHETIC_ONLY',
  CYRA_LAB_SCENARIO: 'success',
  SUPABASE_URL: 'http://127.0.0.1:1',
  SUPABASE_ANON_KEY: 'a'.repeat(40),
  CYRA_FRESH_SERVICE_ROLE_KEY: 'b'.repeat(40),
  CREDENTIAL_ENCRYPTION_KEY: 'c'.repeat(64),
  PDF_STORAGE_UPLOAD_HMAC_SECRET: 'd'.repeat(64),
  PDF_STORAGE_ADMIN_HMAC_SECRET: 'e'.repeat(64),
  PDF_DRIVE_ROOT_FOLDER_ID: 'offline_only',
  PDF_STORAGE_BRIDGE_URL: 'https://script.google.com/macros/s/offline_only/exec',
});
const { createApp } = await import('../services/credential-service/dist/index.js');
const server = createApp().listen(0, '127.0.0.1');
try {
  await once(server, 'listening');
  for (const path of [
    'prelaunch/access',
    'prelaunch/dashboard',
    'prelaunch/pdf/pay',
    'prelaunch/pdf/upload',
    'pdf/pay',
    'pdf/settle',
    'admin/teams/abc/confirm-payment',
  ]) {
    const r = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paid: true, scenario: 'success' }),
    });
    assert.equal(r.status, 404, path);
  }
  const callback = 'http://127.0.0.1:' + server.address().port + '/register/payment/callback';
  for (const [method, body, status] of [
    ['GET', undefined, 200], ['POST', '{"paid":true}', 503],
    ['POST', '{', 503], ['POST', 'x'.repeat(65537), 413], ['PUT', '', 405],
  ]) {
    const r = await fetch(callback, { method, body, headers: { 'Content-Type': 'application/json' } });
    assert.equal(r.status, status);
    assert.match(r.headers.get('cache-control'), /no-store/);
    assert.deepEqual(await r.json(), method === 'GET'
      ? { reachable: true, integration: 'pending' } : { integration: 'pending' });
  }
  console.log('PASS pending callback, invalid JSON and size limit');
  console.log('PASS compiled fresh client and server exclude test entry points');
} finally {
  server.close();
}

const config=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
const includes=config.functions['api/index.ts'].includeFiles;
assert.ok(includes.includes('shared/pdf/*.mjs') && includes.includes('node_modules/@embedpdf/pdfium/dist/pdfium.wasm'));
const wasm=readFileSync(new URL('../node_modules/@embedpdf/pdfium/dist/pdfium.wasm',import.meta.url));
assert.ok(WebAssembly.validate(wasm));
assert.ok(readdirSync(assets).some(name=>name.endsWith('.wasm') && readFileSync(join(assets,name)).equals(wasm)));
assert.ok(!/credentials\/(generate|send-emails)|registration_documents|toggle-registration|emails\/process-queue/.test(js));
console.log('PASS matching PDFium binaries, function includes and browser route checks');

const backend=fileURLToPath(new URL('../services/credential-service/dist/',import.meta.url));
const serverJs=readdirSync(backend,{recursive:true}).filter(n=>n.endsWith('.js')).map(n=>readFileSync(join(backend,n),'utf8')).join('\n');
assert.ok(!/pdf_settle_local|CYRA_PRELAUNCH|CYRA_PDF_LOCAL|cyra_lab|localGateway|confirm-payment|registrations\/init|registration_documents|__tests__/.test(serverJs));
assert.ok(!/SUPABASE_SERVICE_ROLE_KEY|CREDENTIAL_ENCRYPTION_KEY|PDF_STORAGE_UPLOAD_HMAC_SECRET|PRIVATE KEY-----/.test(js));
console.log('PASS backend entry and browser secret-name checks');

// After a local Vercel build, check the function itself, independently of the source tree.
if (process.env.CYRA_VERIFY_FUNCTION_DIR) {
  const directory = process.env.CYRA_VERIFY_FUNCTION_DIR;
  const runtime = JSON.parse(readFileSync(join(directory, '.vc-config.json'), 'utf8'));
  assert.equal(runtime.handler, 'api/index.js');
  assert.equal(runtime.runtime, 'nodejs24.x');
  assert.equal(runtime.maxDuration, 180);
  assert.ok(readFileSync(join(directory, 'node_modules/@embedpdf/pdfium/dist/pdfium.wasm')).equals(wasm));
  for (const worker of ['backend.mjs', 'parse.mjs']) {
    assert.ok(readFileSync(join(directory, 'shared/pdf', worker)).equals(
      readFileSync(new URL('../shared/pdf/' + worker, import.meta.url))));
  }
  console.log('PASS packaged runtime, duration, worker sources and PDFium binary');
}
