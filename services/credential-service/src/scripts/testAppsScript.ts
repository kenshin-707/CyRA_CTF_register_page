import crypto from 'node:crypto';
import 'dotenv/config';
import { getEnv } from '../config/env.js';
import { signAppsScriptRequest } from '../lib/appsScriptAuth.js';
import {
  createParticipantFolderViaAppsScript,
  createTeamFolderViaAppsScript,
  getDocumentBinaryViaAppsScript,
  getDocumentMetadataViaAppsScript,
  healthCheckAppsScript,
  replaceDocumentViaAppsScript,
  uploadParticipantIdViaAppsScript,
  uploadPaymentProofViaAppsScript,
} from '../services/googleAppsScriptService.js';

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

async function main() {
  const env = getEnv();
  if (!env.appsScriptWebAppUrl || !env.appsScriptSharedSecret) {
    throw new Error('Set APPS_SCRIPT_WEB_APP_URL and APPS_SCRIPT_SHARED_SECRET before running test:apps-script');
  }

  console.log('1. Testing signed health check...');
  const health = await healthCheckAppsScript();
  console.log('   OK:', health.status, 'rootFolder:', health.rootFolderName, health.rootFolderId);

  console.log('2. Testing invalid signature & replay rejection...');
  const badEnvelope = signAppsScriptRequest({
    operation: 'healthCheck',
    payload: {},
    sharedSecret: 'wrong-secret-00000000000000000000000',
  });
  const badRes = await fetch(env.appsScriptWebAppUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(badEnvelope),
  });
  const badJson = (await badRes.json()) as { ok?: boolean; error?: string };
  if (badJson.ok !== false) throw new Error('Expected invalid signature to fail');
  console.log('   OK rejected bad signature:', badJson.error);

  const goodEnvelope = signAppsScriptRequest({
    operation: 'healthCheck',
    payload: {},
    sharedSecret: env.appsScriptSharedSecret,
  });
  const firstPlay = await fetch(env.appsScriptWebAppUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(goodEnvelope),
  });
  const replay = await fetch(env.appsScriptWebAppUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(goodEnvelope),
  });
  const firstJson = (await firstPlay.json()) as { ok?: boolean };
  const replayJson = (await replay.json()) as { ok?: boolean; error?: string };
  if (!firstJson.ok || replayJson.ok !== false) {
    throw new Error('Expected replay of identical requestId to fail');
  }
  console.log('   OK replay protection blocked duplicate requestId:', replayJson.error);

  const testTeamId = crypto.randomUUID();
  const testParticipantId = crypto.randomUUID();
  const testRef = `CYRA-TEST-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  console.log('3. Testing team + participant folder creation & duplicate prevention...');
  const f1 = await createTeamFolderViaAppsScript({ teamId: testTeamId, registrationReference: testRef });
  const f2 = await createTeamFolderViaAppsScript({ teamId: testTeamId, registrationReference: testRef });
  if (f1.participantIdsTeamFolderId !== f2.participantIdsTeamFolderId) {
    throw new Error('Duplicate team folder created on retry');
  }
  const pf = await createParticipantFolderViaAppsScript({
    teamId: testTeamId,
    registrationReference: testRef,
    participantId: testParticipantId,
    participantOrder: 1,
  });
  console.log('   OK folders:', f1.teamFolderName, pf.participantFolderName);

  console.log('4. Testing participant ID upload & idempotency...');
  const pngBuf = Buffer.from(TINY_PNG_BASE64, 'base64');
  const idemId = `test-id-${Date.now()}`;
  const idUp1 = await uploadParticipantIdViaAppsScript({
    teamId: testTeamId,
    registrationReference: testRef,
    participantId: testParticipantId,
    participantOrder: 1,
    mimeType: 'image/png',
    originalFileName: 'test_college_id.png',
    buffer: pngBuf,
    idempotencyKey: idemId,
  });
  const idUp2 = await uploadParticipantIdViaAppsScript({
    teamId: testTeamId,
    registrationReference: testRef,
    participantId: testParticipantId,
    participantOrder: 1,
    mimeType: 'image/png',
    originalFileName: 'test_college_id.png',
    buffer: pngBuf,
    idempotencyKey: idemId,
  });
  if (idUp1.fileId !== idUp2.fileId) {
    throw new Error('Idempotent retry created duplicate file');
  }
  console.log('   OK participant ID fileId:', idUp1.fileId);

  console.log('5. Testing payment proof upload...');
  const payUp = await uploadPaymentProofViaAppsScript({
    teamId: testTeamId,
    registrationReference: testRef,
    mimeType: 'image/png',
    originalFileName: 'test_payment.png',
    buffer: pngBuf,
    idempotencyKey: `test-pay-${Date.now()}`,
  });
  console.log('   OK payment proof fileId:', payUp.fileId);

  console.log('6. Testing metadata & binary download...');
  const meta = await getDocumentMetadataViaAppsScript(idUp1.fileId);
  const downloaded = await getDocumentBinaryViaAppsScript(idUp1.fileId);
  if (downloaded.buffer.length !== pngBuf.length || meta.fileId !== idUp1.fileId) {
    throw new Error('Downloaded document bytes or metadata mismatch');
  }
  console.log('   OK retrieved bytes:', downloaded.buffer.length);

  console.log('7. Testing document replacement + archiving...');
  const replaced = await replaceDocumentViaAppsScript({
    existingFileId: idUp1.fileId,
    teamId: testTeamId,
    registrationReference: testRef,
    participantId: testParticipantId,
    participantOrder: 1,
    documentType: 'college_id',
    mimeType: 'image/png',
    originalFileName: 'replaced_id.png',
    buffer: pngBuf,
    idempotencyKey: `test-rep-${Date.now()}`,
    reason: 'Automated integration test archive verification',
  });
  console.log('   OK archived old fileId:', replaced.archivedFileId, 'new fileId:', replaced.newDocument.fileId);
  console.log('\nALL APPS SCRIPT BRIDGE CHECKS PASSED.');
}

main().catch((err) => {
  console.error('[test:apps-script] FAILED:', err);
  process.exit(1);
});
