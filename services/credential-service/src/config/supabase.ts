import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { getEnv } from './env.js';

let adminClient: SupabaseClient | null = null;

/**
 * Returns a Supabase client authenticated with the backend-only service_role key.
 * NEVER import or expose this pattern in frontend code.
 */
export function getSupabaseAdmin(): SupabaseClient {
  if (!adminClient) {
    const env = getEnv();
    adminClient = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return adminClient;
}

/**
 * Ephemeral anon client used exclusively for admin password re-verification on sensitive exports.
 */
export function createEphemeralAuthClient(): SupabaseClient {
  const env = getEnv();
  return createClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
