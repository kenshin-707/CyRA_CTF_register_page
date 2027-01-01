import { registrationFetch } from './registrationTiming';
import { z } from 'zod';
export interface AvailabilityResult {
  team_name_taken: boolean;
  transaction_id_taken: boolean;
  taken_usernames: string[];
  taken_emails: string[];
}

export async function checkRegistrationAvailability(
  params: {
    teamName?: string;
    usernames?: string[];
    emails?: string[];
  },
  signal?: AbortSignal,
): Promise<AvailabilityResult> {
  signal?.throwIfAborted();
  const key = JSON.stringify(params);
  let entry = inflight.get(key);
  if (!entry) {
    const controller = new AbortController();
    const promise = lookup(key, controller.signal).finally(() => {
      if (inflight.get(key)?.controller === controller) inflight.delete(key);
    });
    entry = { controller, promise, users: 0 };
    inflight.set(key, entry);
  }
  const shared = entry;
  shared.users++;
  return new Promise((resolve, reject) => {
    const abort = () => {
      reject(new DOMException('Cancelled', 'AbortError'));
      if (--shared.users === 0) {
        inflight.delete(key);
        shared.controller.abort();
      }
    };
    signal?.addEventListener('abort', abort, { once: true });
    shared.promise.then(resolve, reject).finally(() => signal?.removeEventListener('abort', abort));
  });
}
const inflight = new Map<
  string,
  { controller: AbortController; promise: Promise<AvailabilityResult>; users: number }
>();
const responseSchema = z.object({
  team_name_taken: z.boolean(),
  taken_usernames: z.array(z.string()),
  taken_emails: z.array(z.string()),
});
async function lookup(body: string, signal: AbortSignal): Promise<AvailabilityResult> {
  try {
    const res = await registrationFetch('availability', '/api/public/check-availability', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      signal: AbortSignal.any([signal, AbortSignal.timeout(4500)]),
    });
    if (!res.ok) throw Error();
    return { ...responseSchema.parse(await res.json()), transaction_id_taken: false };
  } catch {
    signal.throwIfAborted();
    throw Error('Unable to verify availability. Check your connection and retry.');
  }
}
