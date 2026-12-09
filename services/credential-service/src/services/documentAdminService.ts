import { getSupabaseAdmin } from '../config/supabase.js';
import { recordAdminAuditLog } from '../security/audit.js';
import type { AuthenticatedAdmin } from '../security/auth.js';
import { validateUploadedFileBuffer } from '../storage/googleDriveService.js';
import {
  getDocumentBinaryViaAppsScript,
  getDocumentMetadataViaAppsScript,
  replaceDocumentViaAppsScript,
  uploadParticipantIdViaAppsScript,
  uploadPaymentProofViaAppsScript,
} from './googleAppsScriptService.js';

export async function listTeamDocumentsPaginatedForAdmin(filters: {
  page: number;
  pageSize: number;
  search?: string;
  documentType?: string;
  verificationStatus?: string;
}) {
  const supabase = getSupabaseAdmin();
  const page = Math.max(1, filters.page);
  const pageSize = Math.min(50, Math.max(1, filters.pageSize));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let teamQuery = supabase
    .from('teams')
    .select(
      'id, registration_reference, team_name, team_category, college_name, leader_name, transaction_id, team_size, payment_status, registration_status, upload_status, drive_folder_id, created_at',
      { count: 'exact' }
    )
    .order('created_at', { ascending: false })
    .range(from, to);

  if (filters.search?.trim()) {
    const safe = filters.search.trim().replace(/[%_,()]/g, ' ').replace(/\s+/g, ' ').trim();
    if (safe) {
      teamQuery = teamQuery.or(
        `team_name.ilike.%${safe}%,registration_reference.ilike.%${safe}%,college_name.ilike.%${safe}%,leader_name.ilike.%${safe}%,transaction_id.ilike.%${safe}%`
      );
    }
  }

  const { data: teams, error: teamErr, count } = await teamQuery;
  if (teamErr) {
    throw new Error(`Failed to fetch teams for document vault: ${teamErr.message}`);
  }

  const teamRows = teams ?? [];
  const total = count ?? 0;
  if (teamRows.length === 0) {
    return {
      items: [],
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  const teamIds = teamRows.map((t) => t.id as string);
  let docQuery = supabase
    .from('registration_documents')
    .select(
      `
      *,
      participants ( full_name, ctf_username, email, is_leader, participant_order )
    `
    )
    .in('team_id', teamIds)
    .order('uploaded_at', { ascending: false });

  if (filters.documentType && filters.documentType !== 'all') {
    docQuery = docQuery.eq('document_type', filters.documentType);
  }
  if (filters.verificationStatus && filters.verificationStatus !== 'all') {
    docQuery = docQuery.eq('verification_status', filters.verificationStatus);
  }

  const { data: docs, error: docErr } = await docQuery;
  if (docErr) {
    throw new Error(`Failed to fetch team documents: ${docErr.message}`);
  }

  const docsByTeam = new Map<string, Array<(typeof docs)[number]>>();
  for (const doc of docs ?? []) {
    const tid = doc.team_id as string;
    const list = docsByTeam.get(tid) ?? [];
    list.push(doc);
    docsByTeam.set(tid, list);
  }

  const items = teamRows.map((t) => ({
    ...t,
    registration_documents: docsByTeam.get(t.id as string) ?? [],
  }));

  return {
    items,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function listAllDocumentsForAdmin(filters?: {
  teamId?: string;
  documentType?: string;
  verificationStatus?: string;
}) {
  const supabase = getSupabaseAdmin();

  let query = supabase
    .from('registration_documents')
    .select(
      `
      *,
      teams ( registration_reference, team_name, team_category, payment_status, registration_status, upload_status ),
      participants ( full_name, ctf_username, email, is_leader, participant_order )
    `
    )
    .order('uploaded_at', { ascending: false })
    .limit(100);

  if (filters?.teamId) {
    query = query.eq('team_id', filters.teamId);
  }
  if (filters?.documentType && filters.documentType !== 'all') {
    query = query.eq('document_type', filters.documentType);
  }
  if (filters?.verificationStatus && filters.verificationStatus !== 'all') {
    query = query.eq('verification_status', filters.verificationStatus);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to fetch document metadata: ${error.message}`);
  }
  return data ?? [];
}

export async function getLiveDriveMetadataForAdmin(documentId: string) {
  const supabase = getSupabaseAdmin();
  const { data: doc, error } = await supabase
    .from('registration_documents')
    .select('id, drive_file_id, registration_reference, document_type, upload_status')
    .eq('id', documentId)
    .single();

  if (error || !doc || !doc.drive_file_id) {
    throw new Error('Document Drive file ID not found');
  }

  return getDocumentMetadataViaAppsScript(doc.drive_file_id as string);
}

export async function getSecureDocumentBinaryForAdmin(params: {
  documentId: string;
  admin: AuthenticatedAdmin;
  download: boolean;
  ipAddress?: string;
  userAgent?: string;
}) {
  const supabase = getSupabaseAdmin();

  const { data: doc, error } = await supabase
    .from('registration_documents')
    .select(
      'id, team_id, registration_reference, document_type, storage_file_name, original_file_name, drive_file_id, mime_type'
    )
    .eq('id', params.documentId)
    .single();

  if (error || !doc || !doc.drive_file_id) {
    throw new Error('Document record not found in Google Drive vault');
  }

  const binary = await getDocumentBinaryViaAppsScript(doc.drive_file_id as string);

  await recordAdminAuditLog({
    actorId: params.admin.id,
    actorEmail: params.admin.email,
    action: params.download ? 'document.downloaded' : 'document.viewed',
    targetType: 'registration_document',
    targetId: doc.id as string,
    details: {
      team_id: doc.team_id,
      registration_reference: doc.registration_reference,
      document_type: doc.document_type,
      drive_file_id: doc.drive_file_id,
    },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return {
    buffer: binary.buffer,
    mimeType: (doc.mime_type as string) || binary.mimeType,
    fileName: (doc.storage_file_name as string) || binary.fileName,
  };
}

export async function verifyDocumentByAdmin(params: {
  documentId: string;
  status: 'pending' | 'verified' | 'rejected';
  notes?: string;
  admin: AuthenticatedAdmin;
  ipAddress?: string;
  userAgent?: string;
}) {
  const supabase = getSupabaseAdmin();

  const { data: doc, error } = await supabase
    .from('registration_documents')
    .update({
      verification_status: params.status,
      notes: params.notes?.trim() || null,
      verified_by: params.admin.id,
      verified_at: new Date().toISOString(),
    })
    .eq('id', params.documentId)
    .select('id, team_id, registration_reference, document_type, verification_status')
    .single();

  if (error || !doc) {
    throw new Error(`Failed to verify document: ${error?.message ?? 'Not found'}`);
  }

  await recordAdminAuditLog({
    actorId: params.admin.id,
    actorEmail: params.admin.email,
    action: 'document.verified',
    targetType: 'registration_document',
    targetId: params.documentId,
    details: {
      team_id: doc.team_id,
      registration_reference: doc.registration_reference,
      document_type: doc.document_type,
      verification_status: params.status,
      notes: params.notes ?? null,
    },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return doc;
}

/**
 * Replaces an existing (or repairs an `upload_failed`) document via Apps Script.
 * Existing uploaded files are moved into `CyRA_CTF_2027/Archived_Documents/` rather than deleted.
 */
export async function replaceDocumentByAdmin(params: {
  documentId: string;
  fileBuffer: Buffer;
  mimeType: string;
  originalName: string;
  reason: string;
  admin: AuthenticatedAdmin;
  ipAddress?: string;
  userAgent?: string;
}) {
  const supabase = getSupabaseAdmin();

  const { data: existing, error: fetchErr } = await supabase
    .from('registration_documents')
    .select(
      `
      *,
      teams ( team_name, drive_folder_id ),
      participants ( full_name, participant_order )
    `
    )
    .eq('id', params.documentId)
    .single();

  if (fetchErr || !existing) {
    throw new Error('Target document record not found');
  }

  const documentType = existing.document_type as 'college_id' | 'payment_proof' | 'additional_document';
  validateUploadedFileBuffer({
    buffer: params.fileBuffer,
    mimeType: params.mimeType,
    originalName: params.originalName,
    documentType,
  });

  const participantObj = Array.isArray(existing.participants)
    ? existing.participants[0]
    : (existing.participants as { full_name?: string; participant_order?: number } | null);
  const teamObj = Array.isArray(existing.teams)
    ? existing.teams[0]
    : (existing.teams as { team_name?: string; drive_folder_id?: string | null } | null);

  const partOrder = participantObj?.participant_order;
  const participantName = participantObj?.full_name;
  const teamName = teamObj?.team_name;
  const driveFolderId = teamObj?.drive_folder_id ?? null;

  const replacementKey = `admin-replace:${params.documentId}:${Date.now()}`;

  let newFileMeta;
  let archivedDriveFileId: string | null = null;

  if (existing.drive_file_id) {
    const replaced = await replaceDocumentViaAppsScript({
      existingFileId: existing.drive_file_id as string,
      teamId: existing.team_id as string,
      registrationReference: existing.registration_reference as string,
      teamName,
      driveFolderId,
      participantId: existing.participant_id as string | undefined,
      participantName,
      participantOrder: Number(partOrder ?? 1),
      documentType,
      mimeType: params.mimeType,
      originalFileName: params.originalName,
      buffer: params.fileBuffer,
      idempotencyKey: replacementKey,
      reason: params.reason,
    });
    newFileMeta = replaced.newDocument;
    archivedDriveFileId = replaced.archivedFileId;
  } else if (documentType === 'college_id' && existing.participant_id) {
    newFileMeta = await uploadParticipantIdViaAppsScript({
      teamId: existing.team_id as string,
      registrationReference: existing.registration_reference as string,
      teamName,
      driveFolderId,
      participantId: existing.participant_id as string,
      participantName,
      participantOrder: Number(partOrder ?? 1),
      mimeType: params.mimeType,
      originalFileName: params.originalName,
      buffer: params.fileBuffer,
      idempotencyKey: replacementKey,
    });
  } else {
    newFileMeta = await uploadPaymentProofViaAppsScript({
      teamId: existing.team_id as string,
      registrationReference: existing.registration_reference as string,
      teamName,
      driveFolderId,
      mimeType: params.mimeType,
      originalFileName: params.originalName,
      buffer: params.fileBuffer,
      idempotencyKey: replacementKey,
    });
  }

  const { data: insertedNew, error: insErr } = await supabase
    .from('registration_documents')
    .insert({
      registration_reference: existing.registration_reference,
      team_id: existing.team_id,
      participant_id: existing.participant_id,
      document_type: documentType,
      original_file_name: params.originalName.slice(0, 200),
      storage_file_name: newFileMeta.fileName,
      drive_file_id: newFileMeta.fileId,
      drive_parent_folder_id: newFileMeta.parentFolderId,
      mime_type: newFileMeta.mimeType || params.mimeType,
      file_size: newFileMeta.fileSize || params.fileBuffer.length,
      upload_status: 'uploaded',
      verification_status: 'pending',
      idempotency_key: replacementKey,
      archived_drive_file_id: archivedDriveFileId,
      notes: `Replaced previous file (${existing.storage_file_name}) by ${params.admin.email}: ${params.reason}`,
    })
    .select('*')
    .single();

  if (insErr || !insertedNew) {
    throw new Error(`Failed to save replacement document record: ${insErr?.message ?? 'Unknown'}`);
  }

  await supabase
    .from('registration_documents')
    .update({
      upload_status: 'replaced',
      replaced_by: insertedNew.id,
      notes: `Superseded by document ${insertedNew.id}: ${params.reason}`,
    })
    .eq('id', params.documentId);

  if (documentType === 'college_id' && existing.participant_id) {
    await supabase
      .from('participants')
      .update({ college_id_path: `gdrive://${newFileMeta.fileId}` })
      .eq('id', existing.participant_id);
  } else if (documentType === 'payment_proof') {
    await supabase
      .from('payments')
      .update({ screenshot_path: `gdrive://${newFileMeta.fileId}` })
      .eq('team_id', existing.team_id);
  }

  await supabase.from('registration_history').insert({
    team_id: existing.team_id,
    action: 'document_replaced',
    previous_status: String(existing.drive_file_id ?? existing.upload_status),
    new_status: newFileMeta.fileId,
    notes: `${documentType} replaced by admin (${params.admin.email}): ${params.reason}`,
    actor_id: params.admin.id,
    actor_email: params.admin.email,
  });

  await recordAdminAuditLog({
    actorId: params.admin.id,
    actorEmail: params.admin.email,
    action: 'document.replaced',
    targetType: 'registration_document',
    targetId: insertedNew.id as string,
    details: {
      replaced_document_id: params.documentId,
      archived_drive_file_id: archivedDriveFileId,
      new_drive_file_id: newFileMeta.fileId,
      reason: params.reason,
    },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return insertedNew;
}
