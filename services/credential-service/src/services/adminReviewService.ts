import { getSupabaseAdmin } from '../config/supabase.js';
import { recordAdminAuditLog } from '../security/audit.js';
import type { AuthenticatedAdmin } from '../security/auth.js';
import { generateCredentialsForApprovedParticipants } from './credentialService.js';
import { enqueueTeamCredentialsEmail } from './emailQueueService.js';
import {
  deleteDocumentsViaAppsScript,
  isAppsScriptConfigured,
} from './googleAppsScriptService.js';
import { getCentralizedRegistrationStatus } from './registrationService.js';

export async function confirmTeamPaymentAndReleaseCredentials(params: {
  teamId: string;
  notes?: string;
  admin: AuthenticatedAdmin;
  ipAddress?: string;
  userAgent?: string;
}) {
  const supabase = getSupabaseAdmin();
  const { data: team, error: teamErr } = await supabase
    .from('teams')
    .select('id, registration_reference, team_name, leader_email, payment_status, registration_status, upload_status')
    .eq('id', params.teamId)
    .single();

  if (teamErr || !team) {
    throw new Error('Team not found');
  }
  if (team.registration_status === 'rejected') {
    throw new Error('Cannot confirm payment for a rejected registration');
  }

  const alreadyConfirmed =
    team.payment_status === 'approved' && team.registration_status === 'approved';
  const now = new Date().toISOString();

  if (!alreadyConfirmed) {
    const { error: payErr } = await supabase
      .from('payments')
      .update({
        verification_status: 'approved',
        verification_notes: params.notes?.trim() || 'Finance payment verified & confirmed by admin',
        verified_by: params.admin.id,
        verified_at: now,
      })
      .eq('team_id', params.teamId);

    if (payErr) {
      throw new Error(`Failed to confirm payment: ${payErr.message}`);
    }

    const { error: updTeamErr } = await supabase
      .from('teams')
      .update({
        payment_status: 'approved',
        registration_status: 'approved',
        upload_status: 'payment_verified',
        review_notes: params.notes?.trim() || 'Finance payment verified & confirmed by admin',
        reviewed_by: params.admin.id,
        reviewed_at: now,
      })
      .eq('id', params.teamId);

    if (updTeamErr) {
      throw new Error(`Failed to update team approval: ${updTeamErr.message}`);
    }

    await Promise.all([
      supabase
        .from('registration_documents')
        .update({
          verification_status: 'verified',
          verified_by: params.admin.id,
          verified_at: now,
        })
        .eq('team_id', params.teamId)
        .eq('document_type', 'payment_proof')
        .eq('upload_status', 'uploaded'),
      supabase.from('registration_history').insert({
        team_id: params.teamId,
        action: 'payment_confirmed',
        previous_status: `payment:${team.payment_status}|reg:${team.registration_status}`,
        new_status: 'payment:approved|reg:approved',
        notes: params.notes?.trim() || 'Payment verified by administrator',
        actor_id: params.admin.id,
        actor_email: params.admin.email,
      }),
    ]);
  }

  // Generate encrypted credentials ONCE (idempotent: skips if already generated)
  const credResult = await generateCredentialsForApprovedParticipants({
    teamId: params.teamId,
    admin: params.admin,
  });

  // Queue consolidated Stage 2 email exclusively to team leader (independent of payment/credentials persistence)
  let emailResult = {
    queued: false,
    alreadySent: false,
    sentImmediately: false,
    outgoingEmailsEnabled: false,
    error: undefined as string | undefined,
  };
  try {
    const qRes = await enqueueTeamCredentialsEmail({ teamId: params.teamId });
    emailResult = { ...qRes, error: undefined };
  } catch (err) {
    emailResult.error = err instanceof Error ? err.message : 'Email queueing error';
  }

  await recordAdminAuditLog({
    actorId: params.admin.id,
    actorEmail: params.admin.email,
    action: alreadyConfirmed ? 'team.payment_confirm_idempotent' : 'team.payment_confirmed',
    targetType: 'team',
    targetId: params.teamId,
    details: {
      registration_reference: team.registration_reference,
      already_confirmed: alreadyConfirmed,
      credentials_generated: credResult.generatedCount,
      credentials_skipped: credResult.skippedCount,
      leader_email_queued: emailResult.queued,
      leader_email_sent: emailResult.sentImmediately,
      notes: params.notes ?? null,
    },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return {
    team_id: params.teamId,
    already_confirmed: alreadyConfirmed,
    payment_status: 'approved' as const,
    registration_status: 'approved' as const,
    verified_by: params.admin.email,
    verified_at: now,
    credentials_generated: credResult.generatedCount,
    credentials_skipped: credResult.skippedCount,
    email: emailResult,
  };
}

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

  if (params.paymentStatus === 'approved' && params.registrationStatus === 'approved') {
    return confirmTeamPaymentAndReleaseCredentials({
      teamId: params.teamId,
      notes: params.notes,
      admin: params.admin,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });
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

  const docVerifyStatus =
    params.paymentStatus === 'approved'
      ? 'verified'
      : params.paymentStatus === 'rejected'
        ? 'rejected'
        : 'pending';

  await Promise.all([
    supabase
      .from('registration_documents')
      .update({
        verification_status: docVerifyStatus,
        verified_by: params.admin.id,
        verified_at: now,
      })
      .eq('team_id', params.teamId)
      .eq('document_type', 'payment_proof')
      .eq('upload_status', 'uploaded'),
    supabase.from('registration_history').insert({
      team_id: params.teamId,
      action: 'admin_review',
      previous_status: `payment:${team.payment_status}|reg:${team.registration_status}`,
      new_status: `payment:${params.paymentStatus}|reg:${params.registrationStatus}`,
      notes: params.notes ?? 'Status updated by administrator',
      actor_id: params.admin.id,
      actor_email: params.admin.email,
    }),
  ]);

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

export async function getAdminDashboardSummaryData() {
  const supabase = getSupabaseAdmin();

  const [rpcRes, centralState, recentRes, emailConfigRes] = await Promise.all([
    supabase.rpc('get_admin_dashboard_summary'),
    getCentralizedRegistrationStatus(),
    supabase
      .from('teams')
      .select(
        'id, registration_reference, team_name, team_category, team_size, college_name, leader_name, leader_email, expected_amount_inr, payment_status, registration_status, upload_status, created_at'
      )
      .order('created_at', { ascending: false })
      .limit(6),
    supabase.from('event_config').select('*').limit(1).maybeSingle(),
  ]);

  let summary = rpcRes.data as Record<string, number> | null;
  if (rpcRes.error || !summary) {
    // Graceful fallback if migration 0012 RPC is not yet installed
    const [{ data: teamRows }, { data: credRows }] = await Promise.all([
      supabase
        .from('teams')
        .select('team_category, team_size, expected_amount_inr, payment_status, registration_status, upload_status'),
      supabase
        .from('ctf_credentials')
        .select('credential_status, email_delivery_status, platform_provisioning_status'),
    ]);
    const tRows = teamRows ?? [];
    const cRows = credRows ?? [];
    summary = {
      total_teams: tRows.length,
      active_teams: tRows.filter(
        (t) =>
          t.registration_status !== 'rejected' &&
          ['submitted', 'payment_pending', 'payment_verified'].includes(String(t.upload_status))
      ).length,
      total_participants: tRows
        .filter(
          (t) =>
            t.registration_status !== 'rejected' &&
            ['submitted', 'payment_pending', 'payment_verified'].includes(String(t.upload_status))
        )
        .reduce((s, t) => s + Number(t.team_size ?? 0), 0),
      all_participants: tRows.reduce((s, t) => s + Number(t.team_size ?? 0), 0),
      internal_teams: tRows.filter((t) => t.team_category === 'internal').length,
      external_teams: tRows.filter((t) => t.team_category === 'external').length,
      pending_payments: tRows.filter((t) => t.payment_status === 'pending_verification').length,
      approved_registrations: tRows.filter((t) => t.registration_status === 'approved').length,
      rejected_registrations: tRows.filter((t) => t.registration_status === 'rejected').length,
      failed_uploads: tRows.filter((t) => t.upload_status === 'upload_failed').length,
      verified_revenue_inr: tRows
        .filter((t) => t.payment_status === 'approved')
        .reduce((s, t) => s + Number(t.expected_amount_inr ?? 0), 0),
      credentials_generated: cRows.filter((c) => c.credential_status === 'credentials_generated').length,
      emails_sent: cRows.filter((c) => c.email_delivery_status === 'email_sent').length,
      emails_failed: cRows.filter((c) => c.email_delivery_status === 'email_failed').length,
      emails_pending: cRows.filter((c) => c.email_delivery_status === 'pending').length,
      platform_provisioned: cRows.filter(
        (c) => c.platform_provisioning_status === 'platform_account_provisioned'
      ).length,
    };
  }

  const cfgRow = emailConfigRes.data as { outgoing_emails_enabled?: boolean } | null;

  return {
    summary,
    registration_state: centralState,
    outgoing_emails_enabled: cfgRow?.outgoing_emails_enabled === true,
    recent_teams: recentRes.data ?? [],
  };
}

export async function listTeamsPaginatedForAdmin(params: {
  category?: 'internal' | 'external';
  registrationStatus?: 'pending_verification' | 'approved' | 'rejected';
  paymentStatus?: 'pending_verification' | 'approved' | 'rejected';
  search?: string;
  page: number;
  pageSize: number;
}) {
  const supabase = getSupabaseAdmin();
  const page = Math.max(1, params.page);
  const pageSize = Math.min(100, Math.max(1, params.pageSize));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from('teams')
    .select(
      'id, registration_reference, team_name, team_category, team_size, college_name, leader_name, leader_email, leader_phone, transaction_id, expected_amount_inr, payment_status, registration_status, upload_status, drive_folder_id, review_notes, reviewed_by, reviewed_at, created_at',
      { count: 'exact' }
    )
    .order('created_at', { ascending: false })
    .range(from, to);

  if (params.category) {
    query = query.eq('team_category', params.category);
  }
  if (params.registrationStatus) {
    query = query.eq('registration_status', params.registrationStatus);
  }
  if (params.paymentStatus) {
    query = query.eq('payment_status', params.paymentStatus);
  }
  if (params.search?.trim()) {
    const safe = params.search.trim().replace(/[%_,()]/g, ' ').replace(/\s+/g, ' ').trim();
    if (safe) {
      query = query.or(
        `team_name.ilike.%${safe}%,leader_name.ilike.%${safe}%,leader_email.ilike.%${safe}%,registration_reference.ilike.%${safe}%,transaction_id.ilike.%${safe}%,college_name.ilike.%${safe}%`
      );
    }
  }

  const { data, error, count } = await query;
  if (error) {
    throw new Error(`Failed to load paginated teams: ${error.message}`);
  }

  const total = count ?? 0;
  return {
    items: data ?? [],
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function getTeamDetailForAdmin(teamId: string) {
  const supabase = getSupabaseAdmin();

  const [teamRes, partRes, payRes, docsRes, histRes, credRes, emailRes] = await Promise.all([
    supabase.from('teams').select('*').eq('id', teamId).maybeSingle(),
    supabase
      .from('participants')
      .select('id, team_id, full_name, ctf_username, college_name, phone_number, email, college_id_path, is_leader, participant_order, created_at')
      .eq('team_id', teamId)
      .order('participant_order', { ascending: true }),
    supabase.from('payments').select('*').eq('team_id', teamId).maybeSingle(),
    supabase
      .from('registration_documents')
      .select('*')
      .eq('team_id', teamId)
      .order('uploaded_at', { ascending: false }),
    supabase
      .from('registration_history')
      .select('*')
      .eq('team_id', teamId)
      .order('created_at', { ascending: false }),
    supabase
      .from('ctf_credentials')
      .select('id, participant_id, platform_username, credential_status, email_delivery_status, platform_provisioning_status, email_attempts, last_email_error, generated_at, email_sent_at')
      .eq('team_id', teamId),
    supabase
      .from('email_queue')
      .select('id, email_type, recipient_email, status, attempts, last_error, sent_at, created_at')
      .eq('team_id', teamId)
      .order('created_at', { ascending: false }),
  ]);

  if (teamRes.error || !teamRes.data) {
    throw new Error('Team not found');
  }

  return {
    team: {
      ...teamRes.data,
      participants: partRes.data ?? [],
      payments: payRes.data ?? null,
      registration_documents: docsRes.data ?? [],
    },
    history: histRes.data ?? [],
    credentials: credRes.data ?? [],
    emails: emailRes.data ?? [],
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
    .select('id, registration_reference, team_name, team_category, team_size, leader_email, drive_folder_id')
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
        teamName: team.team_name as string,
        driveFolderId: (team.drive_folder_id as string | null) ?? undefined,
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
