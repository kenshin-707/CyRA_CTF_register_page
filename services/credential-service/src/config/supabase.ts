import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getEnv } from './env.js';

let adminClient: SupabaseClient | null = null;

/**
 * Returns the backend-only Supabase client authenticated with `service_role`.
 * Never expose `SUPABASE_SERVICE_ROLE_KEY` to any frontend bundle or response.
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
