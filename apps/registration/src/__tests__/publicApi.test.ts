import { afterEach, expect, it, vi } from 'vitest';
import { checkRegistrationAvailability as lookup } from '../services/registrationService';
import { readSnapshot, parseSnapshot } from '../services/publicEvent';
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it('shares simultaneous availability checks and cancels only the departing member', async () => {
  const fetcher = vi.fn(async () =>
    Response.json({
      team_name_taken: false,
      taken_usernames: [],
      taken_emails: ['a@example.invalid'],
    }),
  );
  vi.stubGlobal('fetch', fetcher);
  const c = new AbortController();
  const first = lookup({ emails: ['a@example.invalid'] }, c.signal);
  const second = lookup({ emails: ['a@example.invalid'] });
  c.abort();
  await expect(first).rejects.toMatchObject({ name: 'AbortError' });
  expect((await second).taken_emails).toEqual(['a@example.invalid']);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher).toHaveBeenCalledWith('/api/public/check-availability', expect.anything());
});
it('never treats malformed data as available', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ registration_open: true }));
  await expect(lookup({ usernames: ['test'] })).rejects.toThrow('Unable to verify');
  expect(() => parseSnapshot({ registration_open: true })).toThrow();
});
it('does not retry rate limits or validation errors', async () => {
  const send = vi.fn(async () => new Response(null, { status: 429 }));
  vi.stubGlobal('fetch', send);
  await expect(readSnapshot(new AbortController().signal)).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(1);
});
