import { getSupabaseAdmin } from '../config/supabase.js';

export async function recordAdminAuditLog(params: {
  actorId: string | null;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  details?: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from('admin_audit_logs').insert({
    actor_id: params.actorId,
    actor_email: params.actorEmail,
    action: params.action,
    target_type: params.targetType,
    target_id: params.targetId ?? null,
    details: params.details ?? {},
    ip_address: params.ipAddress ?? null,
    user_agent: params.userAgent ?? null,
  });

  if (error) {
    if(params.action.startsWith('credentials.')||params.action==='roster.export')throw Error('Credential audit unavailable');
    console.error('[audit] Audit insert failed');
  }
}
