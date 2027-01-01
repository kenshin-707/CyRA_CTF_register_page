// Operator-only utility. Offline inventory validation is the default.
// Never print underlying errors, identifiers, tokens, documents or URLs.
import { readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pdfDriveFromEnv } from '../services/credential-service/dist/pdf/storage.js';
const args = process.argv.slice(2);
const check = (value) => {
  if (!value) throw Error();
};
function configured(prefix) {
  check(process.env.NODE_TLS_REJECT_UNAUTHORIZED !== '0' && !process.env.VERCEL);
  const env = {};
  for (const k of [
    'PDF_STORAGE_BRIDGE_URL',
    'PDF_DRIVE_ROOT_FOLDER_ID',
    'PDF_STORAGE_UPLOAD_HMAC_SECRET',
    'PDF_STORAGE_ADMIN_HMAC_SECRET',
  ])
    env[k] = process.env[prefix + k];

  return pdfDriveFromEnv(env);
}
async function reconcile() {
  check(args.length <= 1 && (!args.length || args[0] === '--inspect-final'));
  const dir = resolve('../registration_site_exp/.local-backups/optimized-matrix');
  const json = (name) => JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8'));
  const batch = json('ids'),
    row = json('19'),
    match = json('18');
  check(
    row.optimized === true &&
      row.state === 'warm' &&
      row.n === 2990000 &&
      row.target === batch.target &&
      /^[a-f0-9]{64}$/.test(row.target) &&
      row.id === batch.ids[9] &&
      /^[\w-]{10,128}$/.test(row.id) &&
      new Set(batch.ids).size === 10 &&
      /^[a-f0-9]{64}$/.test(row.digest) &&
      match.digest === row.digest &&
      match.n === row.n &&
      row.team.teamName === 'Synthetic Benchmark' &&
      /^CYRA-2027-[A-F0-9]{6}$/.test(row.team.registrationReference) &&
      /^[a-f0-9-]{36}$/.test(row.team.teamId),
  );
  const team = {
    teamId: row.team.teamId,
    registrationReference: row.team.registrationReference,
    teamName: row.team.teamName,
  };
  for (let i = 0; i < 19; i++) {
    const prev = json(String(i)),
      timing = json(i + '.timing');
    check(
      prev.id !== row.id && prev.target === row.target && timing.n === prev.n && timing.total > 0,
    );
    if (i >= 16) check(prev.digest === row.digest);
  }
  console.log('Inventory consistent. Final document remains unconfirmed.');
  if (!args.length) return;
  check(process.env.PDF_OPERATOR_APPROVAL === 'inspect-final-only');
  const store = configured('BENCH_');
  check(store.target === row.target);
  // Cold health plus signed metadata only. Never issue a write or reserve an ID.
  const size = await store.inspect(team, row.id, row.digest);
  if (size === null) {
    console.log('ID reported absent. Preserve evidence for manual investigation.');
    process.exitCode = 2;
    return;
  }
  check(size === row.n);
  console.log('Verified exact ID, private metadata, digest and size.');
}
try {
  await reconcile();
} catch {
  console.error('Unconfirmed. Check the saved inventory, approval, benchmark configuration and connectivity. Preserve all evidence.');
  process.exitCode = 1;
}
