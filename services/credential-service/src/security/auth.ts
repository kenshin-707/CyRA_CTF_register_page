import crypto from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { Router, type Request, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import { getEnv } from '../config/env.js';
import { getSupabaseAdmin } from '../config/supabase.js';
export interface AuthenticatedAdmin {
  id: string;
  email: string;
  fullName: string;
  role: 'super_admin' | 'admin' | 'reviewer';
}

declare global {
  namespace Express {
    interface Request {
      admin?: AuthenticatedAdmin;
    }
  }
}

export class AuthFailure extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
const expired = () => new AuthFailure(401, 'expired', 'Session expired or revoked. Sign in again.');
const denied = () =>
  new AuthFailure(403, 'inactive', 'An active administrator account is required.');
const unavailable = () =>
  new AuthFailure(
    503,
    'unavailable',
    'Authentication service unavailable. Please try again shortly.',
  );
const network = () =>
  new AuthFailure(
    502,
    'network',
    'Cannot reach the authentication service. Check connectivity and try again.',
  );
const csrfError = () =>
  new AuthFailure(403, 'csrf', 'Session check failed. Reload the portal before trying again.');
const limited = () =>
  new AuthFailure(429, 'limited', 'Too many attempts. Wait before trying again.');
const invalid = () => new AuthFailure(401, 'invalid_credentials', 'Incorrect email or password.');
const hash = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

function settings() {
  const env = getEnv();
  const origin = process.env.APP_ORIGIN || '';
  const raw = process.env.ADMIN_SESSION_ENCRYPTION_KEY || '';
  const secure = origin.startsWith('https://');
  const local =
    env.nodeEnv !== 'production' &&
    !process.env.VERCEL &&
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  if (
    !/^[0-9a-f]{64}$/i.test(raw) ||
    (!local && !secure) ||
    !env.corsOrigins.includes(origin) ||
    [
      ...Object.values(env.encryptionKeys).map((k) => k.toString('hex')),
      process.env.PDF_STORAGE_UPLOAD_HMAC_SECRET,
      process.env.PDF_STORAGE_ADMIN_HMAC_SECRET,
    ].includes(raw.toLowerCase())
  )
    throw unavailable();
  if (new URL(origin).origin !== origin) throw unavailable();
  const key = Buffer.from(raw, 'hex');
  if (
    !env.supabaseUrl.startsWith('https://') &&
    !(local && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(env.supabaseUrl))
  )
    throw unavailable();
  return {
    key,
    origin,
    secure,
    name: secure ? '__Host-cyra_admin' : 'cyra_admin_local',
    options: { httpOnly: true, secure, sameSite: 'lax' as const, path: '/' },
  };
}
function csrf(id: string) {
  const csrfKey = crypto.createHmac('sha256', settings().key).update('cyra-csrf-v1').digest();
  return crypto.createHmac('sha256', csrfKey).update(id).digest('hex');
}
function cookieId(req: Request) {
  const name = process.env.APP_ORIGIN?.startsWith('https://')
    ? '__Host-cyra_admin'
    : 'cyra_admin_local';
  const values = (req.headers.cookie || '')
    .split(';')
    .map((x) => x.trim())
    .filter((x) => x.startsWith(name + '='));
  const id = values[0]?.slice(name.length + 1);
  return values.length === 1 && /^[a-f0-9]{64}$/.test(id || '') ? id : undefined;
}
function guard(req: Request, id?: string) {
  const origin = req.get('origin');
  if (
    req.get('x-cyra-admin') !== '1' ||
    (req.get('sec-fetch-site') && req.get('sec-fetch-site') !== 'same-origin') ||
    ((req.method !== 'GET' || origin) && origin !== settings().origin)
  )
    throw csrfError();
  if (id && req.method !== 'GET') {
    const given = req.get('x-csrf-token') || '';
    if (
      !/^[0-9a-f]{64}$/.test(given) ||
      !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(csrf(id)))
    )
      throw csrfError();
  }
}
export async function sessionStore(op: string, k: string, args: Record<string, unknown> = {}) {
  try {
    settings();
    const { data, error, status } = await getSupabaseAdmin()
      .rpc('cyra_admin_session', { op, k, args })
      .abortSignal(AbortSignal.timeout(3500));
    if (error) throw status === 0 ? network() : unavailable();
    return data;
  } catch (e) {
    throw e instanceof AuthFailure ? e : network();
  }
}
type Profile = {
  id: string;
  email: string;
  role: AuthenticatedAdmin['role'];
  full_name: string;
  is_active: boolean;
  created_at: string;
};
type Stored = {
  profile: Profile;
  envelope: string;
  version: number;
  expiry: number;
  busy: boolean;
};
type Tokens = { access_token: string; refresh_token: string };
function seal(k: string, tokens: Tokens) {
  const iv = crypto.randomBytes(12);
  const box = crypto.createCipheriv('aes-256-gcm', settings().key, iv);
  box.setAAD(Buffer.from('cyra-session-v1:' + k));
  const bytes = Buffer.concat([box.update(JSON.stringify(tokens)), box.final()]);
  return Buffer.concat([iv, box.getAuthTag(), bytes]).toString('base64');
}
function open(k: string, envelope: string): Tokens {
  try {
    const bytes = Buffer.from(envelope, 'base64');
    const box = crypto.createDecipheriv('aes-256-gcm', settings().key, bytes.subarray(0, 12));
    box.setAAD(Buffer.from('cyra-session-v1:' + k));
    box.setAuthTag(bytes.subarray(12, 28));
    return JSON.parse(Buffer.concat([box.update(bytes.subarray(28)), box.final()]).toString());
  } catch {
    throw expired();
  }
}

// Fixed Supabase Auth operations. A single fetch prevents automatic password or refresh retries.
async function provider(
  action: 'password' | 'refresh_token' | 'user' | 'logout',
  body?: object,
  access?: string,
) {
  settings();
  const { supabaseUrl, supabaseAnonKey } = getEnv();
  const path =
    action === 'user'
      ? 'user'
      : action === 'logout'
        ? 'logout?scope=local'
        : 'token?grant_type=' + action;
  try {
    const res = await fetch(supabaseUrl.replace(/\/$/, '') + '/auth/v1/' + path, {
      method: action === 'user' ? 'GET' : 'POST',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(4500),
      headers: {
        apikey: supabaseAnonKey,
        'Content-Type': 'application/json',
        ...(access ? { Authorization: 'Bearer ' + access } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 429) throw limited();
    if (!res.ok) {
      if (res.status >= 500 || res.status === 408) throw unavailable();
      if (action === 'password') {
        const reason = await res.json().catch(() => ({}));
        if (reason.error_code === 'user_banned') throw denied();
        if (reason.error_code === 'invalid_credentials' || res.status === 400 || res.status === 422)
          throw invalid();

        throw unavailable();
      }
      throw expired();
    }
    if (action === 'logout') return;
    return await res.json();
  } catch (e) {
    throw e instanceof AuthFailure ? e : network();
  }
}
function encoded(k: string, response: any) {
  const { access_token, refresh_token, expires_in, expires_at } = response;
  const expiry = expires_at ?? Math.floor(Date.now() / 1000) + expires_in;
  if (!access_token || !refresh_token || !Number.isFinite(expiry) || expiry <= Date.now() / 1000)
    throw unavailable();
  return { envelope: seal(k, { access_token, refresh_token }), expiry };
}
async function throttle(account: string) {
  if (!(await sessionStore('limit', hash('account:' + account.trim().toLowerCase()))))
    throw limited();
}
async function endProvider(access: string) {
  try {
    await provider('logout', undefined, access);
    return true;
  } catch {
    return false;
  }
}
export async function verifyAdminStepUpPassword(
  email: string,
  password: string,
  expectedId: string,
) {
  if (!password || password.length > 1024) return false;
  await throttle(email);
  try {
    const fresh = await provider('password', { email, password });
    try {
      return Boolean(
        fresh.user?.id === expectedId && fresh.user.email?.toLowerCase() === email.toLowerCase(),
      );
    } finally {
      if (fresh.access_token) await endProvider(fresh.access_token);
    }
  } catch (e) {
    if (e instanceof AuthFailure && e.code === 'invalid_credentials') return false;
    throw e;
  }
}
export function validateIdentity(
  profile: Profile,
  user: { id: string; email?: string },
  roles?: string[],
): AuthenticatedAdmin {
  if (
    !profile.is_active ||
    !user ||
    profile.id !== user.id ||
    user.email?.toLowerCase() !== profile.email.toLowerCase() ||
    !getEnv().allowedAdminRoles.includes(profile.role)
  )
    throw denied();
  if (roles && !roles.includes(profile.role))
    throw new AuthFailure(403, 'forbidden', 'Your role cannot perform this action.');
  return { id: profile.id, email: profile.email, fullName: profile.full_name, role: profile.role };
}
async function resolveSession(k: string): Promise<Stored> {
  const deadline = Date.now() + 6500;
  let pause = 100;
  while (Date.now() < deadline) {
    const row: Stored = await sessionStore('read', k);
    if (!row) throw expired();
    if (!row.busy && row.expiry > Date.now() / 1000 + 60) return row;
    const claim = { lease: crypto.randomUUID(), version: row.version };
    if (!row.busy && (await sessionStore('claim', k, claim))) {
      try {
        const fresh = await provider('refresh_token', {
          refresh_token: open(k, row.envelope).refresh_token,
        });
        validateIdentity(row.profile, fresh.user);
        const updated = await sessionStore('rotate', k, { ...claim, ...encoded(k, fresh) });
        if (!updated) throw expired();
        return updated;
      } catch (e) {
        // An ambiguous rotation cannot safely replay the old refresh token.
        await sessionStore('revoke', k);
        throw e;
      }
    }
    await wait(pause);
    pause = Math.min(800, pause * 2);
  }
  throw unavailable();
}
export function requireAdmin(requiredRoles?: string[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = cookieId(req);
      if (!id)
        throw new AuthFailure(401, 'signed_out', 'Sign in to access the administrator portal.');
      guard(req, id);
      const k = hash(id);
      const row = await resolveSession(k);
      const user = await provider('user', undefined, open(k, row.envelope).access_token);
      req.admin = validateIdentity(row.profile, user, requiredRoles);
      res.locals.profile = row.profile;
      next();
    } catch (e) {
      next(e);
    }
  };
}
export function sessionDigest(req: Request) {
  const id = cookieId(req);
  if (!id) throw expired();
  return hash(id);
}

export const authRouter = Router();
const password = z.string().min(1).max(1024);
authRouter.post('/login', async (req, res, next) => {
  try {
    guard(req);
    if (!req.is('application/json')) throw csrfError();
    const body = z
      .object({ email: z.string().trim().email().max(254), password })
      .strict()
      .parse(req.body);
    await throttle(body.email);
    const fresh = await provider('password', body);
    try {
      if (!fresh.user?.id || fresh.user.email?.toLowerCase() !== body.email.toLowerCase())
        throw denied();
      const prior = cookieId(req);
      if (prior) await sessionStore('revoke', hash(prior));
      const id = crypto.randomBytes(32).toString('hex'),
        k = hash(id);
      const row = await sessionStore('create', k, {
        actor: fresh.user.id,
        email: fresh.user.email,
        ...encoded(k, fresh),
      });
      if (!row) throw denied();
      validateIdentity(row.profile, fresh.user);
      const { name, options } = settings();
      res.cookie(name, id, { ...options, maxAge: 8 * 60 * 60 * 1000 });
      res.json({ profile: row.profile, csrf: csrf(id) });
    } catch (e) {
      if (fresh.access_token) await endProvider(fresh.access_token);
      throw e;
    }
  } catch (e) {
    next(e);
  }
});
const profile = (req: Request, res: Response) => {
  res.json({ profile: res.locals.profile, csrf: csrf(cookieId(req)!) });
};
authRouter.get('/session', requireAdmin(), profile);
authRouter.post('/refresh', requireAdmin(), profile);
authRouter.post(
  '/verify-password',
  requireAdmin(['admin', 'super_admin']),
  async (req, res, next) => {
    try {
      const input = z.object({ password }).strict().parse(req.body);
      if (!(await verifyAdminStepUpPassword(req.admin!.email, input.password, req.admin!.id)))
        throw new AuthFailure(403, 'password', 'Incorrect administrator password.');
      res.json({ verified: true });
    } catch (e) {
      next(e);
    }
  },
);
authRouter.post('/logout', async (req, res, next) => {
  try {
    const id = cookieId(req);
    guard(req, id);
    const { name, options } = settings();
    if (id) {
      const k = hash(id);
      const row = await sessionStore('read', k);
      await sessionStore('revoke', k);
      res.clearCookie(name, options);
      if (row && !(await endProvider(open(k, row.envelope).access_token))) {
        res
          .status(503)
          .json({
            code: 'local_logout',
            error: 'Signed out locally. Provider sign-out could not be confirmed.',
          });
        return;
      }
    } else res.clearCookie(name, options);
    res.sendStatus(204);
  } catch (e) {
    next(e);
  }
});
