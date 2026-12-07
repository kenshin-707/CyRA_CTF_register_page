import { getSupabaseAdmin } from '../config/supabase.js';
import { recordAdminAuditLog } from '../security/audit.js';
import type { AuthenticatedAdmin } from '../security/auth.js';
import {
  deleteDocumentsViaAppsScript,
  isAppsScriptConfigured,
} from './googleAppsScriptService.js';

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

/**
 * Permanently removes a team, its payment, credentials, participants, documents,
 * and deletes associated photos/folders from Google Drive via Apps Script.
 */
export async function removeTeamAndData(params: {
  teamId: string;
  admin: AuthenticatedAdmin;
  ipAddress?: string;
  userAgent?: string;
}) {
  const supabase = getSupabaseAdmin();
  const { data: team, error: teamErr } = await supabase
    .from('teams')
    .select('id, registration_reference, team_name, team_category, team_size, leader_email')
    .eq('id', params.teamId)
    .maybeSingle();

  if (teamErr) {
    throw new Error(`Failed to fetch team for deletion: ${teamErr.message}`);
  }
  if (!team) {
    throw new Error('Team not found');
  }

  const { data: docs } = await supabase
    .from('registration_documents')
    .select('drive_file_id, archived_drive_file_id')
    .eq('team_id', params.teamId);

  const fileIds = Array.from(
    new Set(
      (docs ?? [])
        .flatMap((d) => [d.drive_file_id as string | null, d.archived_drive_file_id as string | null])
        .filter((id): id is string => Boolean(id))
    )
  );

  let trashedDriveFiles = 0;
  let trashedDriveFolders = 0;
  let driveCleanupWarning: string | null = null;

  if (isAppsScriptConfigured()) {
    try {
      const driveRes = await deleteDocumentsViaAppsScript({
        fileIds,
        teamId: params.teamId,
        registrationReference: team.registration_reference as string,
        trashTeamFolders: true,
      });
      trashedDriveFiles = driveRes.trashedFileCount ?? 0;
      trashedDriveFolders = driveRes.trashedFolderCount ?? 0;
    } catch (err) {
      driveCleanupWarning =
        err instanceof Error ? err.message : 'Google Drive cleanup failed during team deletion';
      console.error('[admin] Team Drive cleanup warning:', driveCleanupWarning);
    }
  }

  // Clear leader_participant_id first, then delete team (cascades participants, payments, documents, credentials, history, email_queue)
  await supabase.from('teams').update({ leader_participant_id: null }).eq('id', params.teamId);

  const { error: delErr } = await supabase.from('teams').delete().eq('id', params.teamId);
  if (delErr) {
    throw new Error(`Failed to delete team record: ${delErr.message}`);
  }

  await recordAdminAuditLog({
    actorId: params.admin.id,
    actorEmail: params.admin.email,
    action: 'team.removed',
    targetType: 'team',
    targetId: params.teamId,
    details: {
      registration_reference: team.registration_reference,
      team_name: team.team_name,
      team_category: team.team_category,
      team_size: team.team_size,
      trashed_drive_files: trashedDriveFiles,
      trashed_drive_folders: trashedDriveFolders,
      drive_cleanup_warning: driveCleanupWarning,
    },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return {
    deleted: true,
    teamDeleted: true,
    teamId: params.teamId,
    registrationReference: team.registration_reference as string,
    teamName: team.team_name as string,
    trashedDriveFiles,
    trashedDriveFolders,
    ...(driveCleanupWarning ? { driveCleanupWarning } : {}),
  };
}

/**
 * Permanently removes a participant, their credentials and College ID photo/folder.
 * If they are the only participant in the team, deletes the whole team cleanly.
 */
export async function removeParticipantAndData(params: {
  participantId: string;
  admin: AuthenticatedAdmin;
  ipAddress?: string;
  userAgent?: string;
}) {
  const supabase = getSupabaseAdmin();
  const { data: participant, error: partErr } = await supabase
    .from('participants')
    .select('id, team_id, full_name, ctf_username, email, phone_number, is_leader, participant_order')
    .eq('id', params.participantId)
    .maybeSingle();

  if (partErr) {
    throw new Error(`Failed to fetch participant for deletion: ${partErr.message}`);
  }
  if (!participant) {
    throw new Error('Participant not found');
  }

  const teamId = participant.team_id as string;
  const { data: teamParticipants, error: listErr } = await supabase
    .from('participants')
    .select('id, full_name, ctf_username, email, phone_number, is_leader, participant_order')
    .eq('team_id', teamId)
    .order('participant_order', { ascending: true });

  if (listErr || !teamParticipants) {
    throw new Error(`Failed to inspect team roster: ${listErr?.message ?? 'Unknown'}`);
  }

  if (teamParticipants.length <= 1) {
    return removeTeamAndData({
      teamId,
      admin: params.admin,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });
  }

  const { data: team } = await supabase
    .from('teams')
    .select('id, registration_reference, team_name')
    .eq('id', teamId)
    .single();

  const { data: docs } = await supabase
    .from('registration_documents')
    .select('drive_file_id, archived_drive_file_id')
    .eq('participant_id', params.participantId);

  const fileIds = Array.from(
    new Set(
      (docs ?? [])
        .flatMap((d) => [d.drive_file_id as string | null, d.archived_drive_file_id as string | null])
        .filter((id): id is string => Boolean(id))
    )
  );

  let trashedDriveFiles = 0;
  let trashedDriveFolders = 0;
  let driveCleanupWarning: string | null = null;

  if (isAppsScriptConfigured()) {
    try {
      const driveRes = await deleteDocumentsViaAppsScript({
        fileIds,
        teamId,
        registrationReference: (team?.registration_reference as string | undefined) ?? undefined,
        participantId: params.participantId,
        participantOrder: participant.participant_order as number,
      });
      trashedDriveFiles = driveRes.trashedFileCount ?? 0;
      trashedDriveFolders = driveRes.trashedFolderCount ?? 0;
    } catch (err) {
      driveCleanupWarning =
        err instanceof Error ? err.message : 'Google Drive cleanup failed during participant removal';
      console.error('[admin] Participant Drive cleanup warning:', driveCleanupWarning);
    }
  }

  const remaining = teamParticipants.filter((p) => p.id !== params.participantId);
  const newLeader = remaining[0];

  // Reassign leader reference before deleting participant
  if (participant.is_leader) {
    await supabase
      .from('teams')
      .update({
        leader_participant_id: newLeader.id,
        leader_name: newLeader.full_name,
        leader_email: newLeader.email,
        leader_phone: newLeader.phone_number,
      })
      .eq('id', teamId);
  }

  const { error: delPartErr } = await supabase
    .from('participants')
    .delete()
    .eq('id', params.participantId);

  if (delPartErr) {
    throw new Error(`Failed to delete participant: ${delPartErr.message}`);
  }

  for (let i = 0; i < remaining.length; i++) {
    const member = remaining[i];
    await supabase
      .from('participants')
      .update({
        participant_order: i + 1,
        is_leader: i === 0,
      })
      .eq('id', member.id);
  }

  await supabase
    .from('teams')
    .update({
      team_size: remaining.length,
      expected_amount_inr: remaining.length * 250,
      leader_participant_id: newLeader.id,
      leader_name: newLeader.full_name,
      leader_email: newLeader.email,
      leader_phone: newLeader.phone_number,
    })
    .eq('id', teamId);

  await supabase.from('registration_history').insert({
    team_id: teamId,
    action: 'participant_removed',
    previous_status: `team_size:${teamParticipants.length}`,
    new_status: `team_size:${remaining.length}`,
    notes: `Removed participant ${participant.full_name} (@${participant.ctf_username}) and deleted ID documents.`,
    actor_id: params.admin.id,
    actor_email: params.admin.email,
  });

  await recordAdminAuditLog({
    actorId: params.admin.id,
    actorEmail: params.admin.email,
    action: 'participant.removed',
    targetType: 'participant',
    targetId: params.participantId,
    details: {
      team_id: teamId,
      team_name: team?.team_name ?? null,
      full_name: participant.full_name,
      ctf_username: participant.ctf_username,
      email: participant.email,
      remaining_team_size: remaining.length,
      trashed_drive_files: trashedDriveFiles,
      trashed_drive_folders: trashedDriveFolders,
      drive_cleanup_warning: driveCleanupWarning,
    },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return {
    deleted: true,
    teamDeleted: false,
    participantId: params.participantId,
    teamId,
    remainingTeamSize: remaining.length,
    trashedDriveFiles,
    trashedDriveFolders,
    ...(driveCleanupWarning ? { driveCleanupWarning } : {}),
  };
}
