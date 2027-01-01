import type { AdminUserRecord } from '../../lib/types';

let csrf = '';
export class PortalError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
function broadcast() {
  if (typeof BroadcastChannel === 'function') {
    const channel = new BroadcastChannel('cyra-admin');
    channel.postMessage('changed');
    channel.close();
  }
}
function expire(message: string) {
  csrf = '';
  window.dispatchEvent(new CustomEvent('cyra-expired', { detail: message }));
}
export async function adminFetch(path: string, init: RequestInit = {}) {
  if (!path.startsWith('/api/') || new URL(path, location.origin).origin !== location.origin)
    throw Error('Invalid API path');
  const headers = new Headers(init.headers);
  headers.set('X-Cyra-Admin', '1');
  if (init.method && init.method !== 'GET' && csrf) headers.set('X-CSRF-Token', csrf);
  let response: Response;
  const timeout = AbortSignal.timeout(
    path === '/api/emails/run' ? 45000 : path === '/api/pdf/admin' ? 95000 : path.includes('export') ? 45000 : 22000,
  );
  try {
    response = await fetch(path, {
      ...init,
      headers,
      mode: 'same-origin',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal: init.signal ? AbortSignal.any([timeout, init.signal]) : timeout,
    });
  } catch {
    throw new PortalError(
      'network',
      'Cannot reach the administrator API. Check your connection and retry.',
    );
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const code = body.code || (response.status === 429 ? 'limited' : 'request');
    const message = body.error || 'Administrator service unavailable. Please retry.';
    if (
      code === 'expired' ||
      code === 'inactive' ||
      code === 'csrf' ||
      (code === 'signed_out' && csrf)
    )
      expire(message);
    throw new PortalError(code, message);
  }
  return response;
}
export async function adminData<T>(path: string, body?: unknown, method = 'POST'): Promise<T> {
  const response = await adminFetch(
    path,
    body === undefined
      ? {}
      : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
  );
  return response.json();
}
async function session(path: string, body?: unknown) {
  const result = await adminData<{ profile: AdminUserRecord; csrf: string }>(path, body);
  if (!result.profile?.id || !result.csrf)
    throw new PortalError('unavailable', 'Invalid session response. Please retry.');
  csrf = result.csrf;
  return result.profile;
}
export async function signInAdmin(email: string, password: string) {
  const profile = await session('/api/auth/login', { email, password });
  broadcast();
  return profile;
}
export async function getCurrentAdminProfile(): Promise<AdminUserRecord | null> {
  try {
    return await session('/api/auth/session');
  } catch (e) {
    if (e instanceof PortalError && e.code === 'signed_out') return null;
    throw e;
  }
}
export const refreshAdminSession = () => session('/api/auth/refresh', {});
export async function signOutAdmin() {
  try {
    await adminFetch('/api/auth/logout', { method: 'POST' });
  } catch (e) {
    if (!(e instanceof PortalError && e.code === 'local_logout')) throw e;
    expire(e.message);
    broadcast();
    return;
  }
  csrf = '';
  broadcast();
}
