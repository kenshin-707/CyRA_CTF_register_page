import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { canonicalJsonStringify, signAppsScriptRequest } from '../lib/appsScriptAuth.js';
import { postOnce } from '../uploads/provider.js';
import type { EmailContent } from './templates.js';

const response = z
  .object({
    statusCode: z.literal(200),
    requestId: z.string().uuid(),
    operation: z.enum(['healthCheck', 'sendEmail']),
    proof: z.string().regex(/^[a-f0-9]{64}$/),
    data: z
      .object({
        status: z.enum(['healthy', 'unknown', 'sent', 'uncertain', 'deferred', 'busy']),
        remaining: z.number().int().min(0).max(95),
      })
      .strict(),
  })
  .strict();

export const deliveryKey = (key: string) => createHash('sha256').update(key).digest('hex');

export async function relay(
  config: { url: string; secret: string },
  limit: number,
  key?: string,
  message?: EmailContent & { to: string },
) {
  const operation = message ? 'sendEmail' : 'healthCheck';
  const req = signAppsScriptRequest({
    operation,
    sharedSecret: config.secret,
    payload: { limit, ...(key ? { key } : {}), ...message },
  });
  const res = await postOnce(config.url, JSON.stringify(req), message ? 15000 : 7000);
  if (!/^application\/json\b/i.test(res.headers.get('content-type') || ''))
    throw Error('Invalid relay reply');
  const { requestId, operation: op, data, proof } = response.parse(await res.json());
  const digest = deliveryKey(canonicalJsonStringify({ requestId, operation: op, data }));
  const expected = createHmac('sha256', config.secret)
    .update('mail.v1.' + req.signature + '.' + digest)
    .digest();
  if (
    requestId !== req.requestId ||
    operation !== op ||
    !timingSafeEqual(expected, Buffer.from(proof, 'hex')) ||
    data.remaining > limit
  )
    throw Error('Invalid relay proof');
  return data;
}
