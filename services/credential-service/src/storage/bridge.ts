import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { StorageConfig } from '../config/env.js';
import { canonicalJsonStringify as canonical } from '../lib/appsScriptAuth.js';
import { postOnce } from '../uploads/provider.js';
const hash = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');
const mac = (s: string, key: string) => createHmac('sha256', key).update(s).digest('hex');
const denied = () => Error('Storage verification failed');
const valid = (s: unknown, expected: string) =>
  typeof s === 'string' &&
  /^[a-f0-9]{64}$/.test(s) &&
  timingSafeEqual(Buffer.from(s, 'hex'), Buffer.from(expected, 'hex'));

export function verifyResponse(raw: unknown, signature: string, key: string, requestId: string) {
  if (!raw || typeof raw !== 'object') throw denied();
  const { proof, ...result } = raw as Record<string, unknown>;
  if (
    result.requestId !== requestId ||
    !valid(proof, mac('response.' + signature + '.' + hash(canonical(result)), key))
  )
    throw denied();
  return result;
}

const receipt = z
  .object({
    requestId: z.string().uuid(),
    correlationId: z.string().uuid(),
    ok: z.literal(true),
    data: z.record(z.string(), z.unknown()),
  })
  .strict();

export async function exchange(
  c: StorageConfig,
  operation: string,
  payload: Record<string, unknown>,
) {
  const key = ['readTeamPdf', 'provisionPdfIds'].includes(operation) ? c.admin : c.upload;
  const requestId = randomUUID(),
    timestamp = Date.now(),
    nonce = randomBytes(16).toString('hex');
  const signature = mac(
    [2, timestamp, requestId, operation, nonce, hash(canonical(payload))].join('.'),
    key,
  );
  const response = await postOnce(
    c.url,
    JSON.stringify({ version: 2, timestamp, requestId, operation, nonce, payload, signature }),
    // One budget covers POST, the allowlisted result redirect and the response body.
    ['writePdf', 'writeBoundPdf'].includes(operation)
      ? 45000
      : ['pdfHealth', 'reservePdfId', 'inspectPdf'].includes(operation)
        ? 15000
        : 35000,
  );
  if (
    !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') ?? '') ||
    !response.body
  )
    throw denied();
  const reader = response.body.getReader(),
    chunks: Buffer[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > (operation === 'readTeamPdf' ? 4020000 : 65536)) {
      await reader.cancel();
      throw denied();
    }
    chunks.push(Buffer.from(value));
  }
  const raw = JSON.parse(Buffer.concat(chunks).toString());
  const { data } = receipt.parse(verifyResponse(raw, signature, key, requestId));
  return data;
}
