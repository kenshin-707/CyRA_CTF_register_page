// Distinguish a throttled POST from a failed result GET. Neither is replayed.
export class ProviderError extends Error {
  constructor(readonly refused: boolean) {
    super('Storage request failed');
  }
}

export async function postOnce(url: string, body: string, timeoutMs: number) {
  const signal = AbortSignal.timeout(timeoutMs);
  let response = await fetch(url, {
    method: 'POST',
    redirect: 'manual',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body,
  });
  const redirect = response.status === 302 || response.status === 303;
  if (redirect) {
    const target = new URL(response.headers.get('location') ?? '');
    await response.body?.cancel();
    if (
      target.origin !== 'https://script.googleusercontent.com' ||
      target.username ||
      target.password ||
      target.pathname !== '/macros/echo'
    )
      throw Error('Invalid result location');
    response = await fetch(target, { method: 'GET', redirect: 'manual', signal });
  }
  if (response.status !== 200) {
    await response.body?.cancel();
    throw new ProviderError(!redirect && response.status === 429);
  }
  return response;
}
