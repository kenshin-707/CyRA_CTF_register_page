import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getEnv } from '../config/env.js';
import { createEphemeralAuthClient, getSupabaseAdmin } from '../config/supabase.js';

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

export async function authenticateAdminBearer(
  authHeader: string | undefined,
  requiredRoles?: string[]
): Promise<{ status: number; error: string } | { admin: AuthenticatedAdmin }> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { status: 401, error: 'Missing bearer authorization token' };
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return { status: 401, error: 'Empty authorization token' };
  }

  const supabase = getSupabaseAdmin();
  const { data: userData, error: userError } = await supabase.auth.getUser(token);
  if (userError || !userData.user) {
    return { status: 401, error: 'Invalid or expired Supabase session token' };
  }

  const { data: adminRow, error: adminError } = await supabase
    .from('admin_users')
    .select('id, email, full_name, role, is_active')
    .eq('id', userData.user.id)
    .eq('is_active', true)
    .single();

  if (adminError || !adminRow) {
    return { status: 403, error: 'Forbidden: active administrator role required' };
  }

  const allowed = requiredRoles ?? getEnv().allowedAdminRoles;
  if (!allowed.includes(adminRow.role)) {
    return { status: 403, error: `Forbidden: requires role in [${allowed.join(', ')}]` };
  }

  return {
    admin: {
      id: adminRow.id as string,
      email: adminRow.email as string,
      fullName: adminRow.full_name as string,
      role: adminRow.role as AuthenticatedAdmin['role'],
    },
  };
}

export function requireAdmin(requiredRoles?: string[]) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await authenticateAdminBearer(req.headers.authorization, requiredRoles);
      if ('error' in result) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      req.admin = result.admin;
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Allows either a Cron/Scheduler secret (`X-Queue-Secret`) or an authenticated super_admin/admin.
 */
export async function requireAdminOrQueueSecret(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const env = getEnv();
    const provided = req.header('x-queue-secret')?.trim();
    if (env.queueWorkerSecret && provided) {
      const expectedBuf = Buffer.from(env.queueWorkerSecret, 'utf8');
      const providedBuf = Buffer.from(provided, 'utf8');
      if (
        expectedBuf.length === providedBuf.length &&
        crypto.timingSafeEqual(expectedBuf, providedBuf)
      ) {
        next();
        return;
      }
      res.status(403).json({ error: 'Invalid X-Queue-Secret' });
      return;
    }

    const result = await authenticateAdminBearer(req.headers.authorization, [
      'super_admin',
      'admin',
    ]);
    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    req.admin = result.admin;
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Verifies the administrator's password via Supabase Auth as a step-up check
 * before decrypting and exporting sensitive CTF credentials.
 */
export async function verifyAdminStepUpPassword(email: string, password: string): Promise<boolean> {
  if (!password || password.length < 6) return false;
  const authClient = createEphemeralAuthClient();
  const { data, error } = await authClient.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    return false;
  }
  return data.user.email?.toLowerCase() === email.toLowerCase();
}
