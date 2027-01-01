// Operator-only utility. Only an explicitly approved provisioning request is supported.
// Never print underlying errors, identifiers, tokens, documents or URLs.
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { pdfDriveFromEnv } from '../services/credential-service/dist/pdf/storage.js';
const args = process.argv.slice(2);
const check = (value) => {
  if (!value) throw Error();
};
function configured(prefix) {
  check(process.env.NODE_TLS_REJECT_UNAUTHORIZED !== '0' && !process.env.VERCEL);
  const env = { PDF_UPLOAD_MODE: 'preallocated' };
  for (const k of [
    'PDF_STORAGE_BRIDGE_URL',
    'PDF_DRIVE_ROOT_FOLDER_ID',
    'PDF_STORAGE_UPLOAD_HMAC_SECRET',
    'PDF_STORAGE_ADMIN_HMAC_SECRET',
  ])
    env[k] = process.env[prefix + k];
  if (!prefix) env.CREDENTIAL_ENCRYPTION_KEY = process.env.CREDENTIAL_ENCRYPTION_KEY;
  return pdfDriveFromEnv(env);
}
async function provision() {
  check(
    args[0] === '--provision' && args.length === 2 &&
      /^(?:[1-9][0-9]?|100)$/.test(args[1]) &&
      process.env.PDF_OPERATOR_APPROVAL === 'provision-' + args[1],
  );
  const store = configured('');
  process.umask(0o077);
  const base = resolve('.local-backups/drive-batches');
  mkdirSync(base, { recursive: true, mode: 0o700 });
  const folder = join(base, randomUUID());
  mkdirSync(folder, { mode: 0o700 });
  await store.health();
  const ids = await store.provision(Number(args[1]));
  // Adapter validates every identifier and target before serialization.
  const sql =
    "begin;\nselect cyra_private.import_pdf_ids('" +
    store.target +
    "',array[" +
    ids.map((id) => "'" + id + "'").join(',') +
    ']);\ncommit;\n';
  writeFileSync(join(folder, 'import.sql'), sql, { mode: 0o600, flag: 'wx', flush: true });
  console.log(
    'Signed batch verified. Private owner import saved in a new drive-batches directory. No SQL executed.',
  );
}
try {
  await provision();
} catch {
  console.error(
    'Verification incomplete. Check approval, inventory, configuration and connectivity. Do not retry writes automatically.',
  );
  process.exitCode = 1;
}
