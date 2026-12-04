import { getSupabaseAdmin } from '../config/supabase.js';
import { recordAdminAuditLog } from '../security/audit.js';
import type { AuthenticatedAdmin } from '../security/auth.js';

export async function reviewTeamPaymentAndRegistration(params: {
  teamId: string;
  paymentStatus: 'pending_verification' | 'approved' | 'rejected';
  registrationStatus: 'pending_verification' | 'approved' | 'rejected';
  notes?: string;
  admin: AuthenticatedAdmin;
  ipAddress?: string;
  userAgent?: string;
}) {
  if (params.registrationStatus === 'approved' && params.paymentStatus !== 'approved') {
    throw new Error('Registration cannot be approved until payment is approved');
  }

  const supabase = getSupabaseAdmin();
  const { data: team, error: teamErr } = await supabase
    .from('teams')
    .select('id, payment_status, registration_status, upload_status')
    .eq('id', params.teamId)
    .single();

  if (teamErr || !team) {
    throw new Error('Team not found');
  }

  const now = new Date().toISOString();
  const nextUploadStatus =
    params.paymentStatus === 'approved'
      ? 'payment_verified'
      : params.paymentStatus === 'pending_verification' && team.upload_status === 'payment_verified'
        ? 'payment_pending'
        : team.upload_status;

  const { error: payErr } = await supabase
    .from('payments')
    .update({
      verification_status: params.paymentStatus,
      verification_notes: params.notes ?? null,
      verified_by: params.admin.id,
      verified_at: now,
    })
    .eq('team_id', params.teamId);

  if (payErr) {
    throw new Error(`Failed to update payment status: ${payErr.message}`);
  }

  const { error: updTeamErr } = await supabase
    .from('teams')
    .update({
      payment_status: params.paymentStatus,
      registration_status: params.registrationStatus,
      upload_status: nextUploadStatus,
      review_notes: params.notes ?? null,
      reviewed_by: params.admin.id,
      reviewed_at: now,
    })
    .eq('id', params.teamId);

  if (updTeamErr) {
    throw new Error(`Failed to update team review status: ${updTeamErr.message}`);
  }

  // Also synchronize payment_proof verification status if approved/rejected from payment queue
  const docVerifyStatus =
    params.paymentStatus === 'approved'
      ? 'verified'
      : params.paymentStatus === 'rejected'
        ? 'rejected'
        : 'pending';

  await supabase
    .from('registration_documents')
    .update({
      verification_status: docVerifyStatus,
      verified_by: params.admin.id,
      verified_at: now,
    })
    .eq('team_id', params.teamId)
    .eq('document_type', 'payment_proof')
    .eq('upload_status', 'uploaded');

  await supabase.from('registration_history').insert({
    team_id: params.teamId,
    action: 'admin_review',
    previous_status: `payment:${team.payment_status}|reg:${team.registration_status}`,
    new_status: `payment:${params.paymentStatus}|reg:${params.registrationStatus}`,
    notes: params.notes ?? 'Status updated by administrator',
    actor_id: params.admin.id,
    actor_email: params.admin.email,
  });

  await recordAdminAuditLog({
    actorId: params.admin.id,
    actorEmail: params.admin.email,
    action: 'team.reviewed',
    targetType: 'team',
    targetId: params.teamId,
    details: {
      payment_status: params.paymentStatus,
      registration_status: params.registrationStatus,
      notes: params.notes ?? null,
    },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return {
    team_id: params.teamId,
    payment_status: params.paymentStatus,
    registration_status: params.registrationStatus,
    reviewed_by: params.admin.email,
    reviewed_at: now,
  };
}
