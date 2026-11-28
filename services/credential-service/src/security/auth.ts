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

export function requireAdmin(requiredRoles?: string[]) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Missing bearer authorization token' });
        return;
      }

      const token = authHeader.slice('Bearer '.length).trim();
      if (!token) {
        res.status(401).json({ error: 'Empty authorization token' });
        return;
      }

      const supabase = getSupabaseAdmin();
      const { data: userData, error: userError } = await supabase.auth.getUser(token);
      if (userError || !userData.user) {
        res.status(401).json({ error: 'Invalid or expired Supabase session token' });
        return;
      }

      const { data: adminRow, error: adminError } = await supabase
        .from('admin_users')
        .select('id, email, full_name, role, is_active')
        .eq('id', userData.user.id)
        .eq('is_active', true)
        .single();

      if (adminError || !adminRow) {
        res.status(403).json({ error: 'Forbidden: active administrator role required' });
        return;
      }

      const allowed = requiredRoles ?? getEnv().allowedAdminRoles;
      if (!allowed.includes(adminRow.role)) {
        res.status(403).json({ error: `Forbidden: requires role in [${allowed.join(', ')}]` });
        return;
      }

      req.admin = {
        id: adminRow.id,
        email: adminRow.email,
        fullName: adminRow.full_name,
        role: adminRow.role,
      };

      next();
    } catch (err) {
      next(err);
    }
  };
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
