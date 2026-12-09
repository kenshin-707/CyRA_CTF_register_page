import { apiUrl, tryGetSupabaseClient } from '../lib/supabase';
import { MAX_IMAGE_UPLOAD_BYTES } from '../lib/constants';
import type {
  ParticipantFormInput,
  RegistrationConfirmation,
  TeamCategory,
} from '../lib/types';
import { formatIndianPhoneForStorage } from '../registration/validation';

export interface AvailabilityResult {
  team_name_taken: boolean;
  transaction_id_taken: boolean;
  taken_usernames: string[];
  taken_emails: string[];
}

async function checkAvailabilityViaSupabaseRpc(params: {
  teamName?: string;
  usernames?: string[];
  emails?: string[];
  transactionId?: string;
}): Promise<AvailabilityResult | null> {
  const supabase = tryGetSupabaseClient();
  if (!supabase) return null;

  const { data, error } = await supabase.rpc('check_registration_availability', {
    p_team_name: params.teamName ?? null,
    p_usernames: params.usernames ?? [],
    p_emails: params.emails ?? [],
    p_transaction_id: params.transactionId ?? null,
  });

  if (error || !data) {
    return null;
  }

  return data as AvailabilityResult;
}

export async function checkRegistrationAvailability(
  params: {
    teamName?: string;
    usernames?: string[];
    emails?: string[];
    transactionId?: string;
  },
  signal?: AbortSignal
): Promise<AvailabilityResult> {
  try {
    const res = await fetch(apiUrl('/api/public/check-availability'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
      signal,
    });

    const payload = (await res.json().catch(() => ({}))) as AvailabilityResult & {
      error?: string;
    };
    if (res.ok) {
      return payload;
    }

    // If the backend route returned an explicit JSON error, surface it directly.
    if (payload.error && res.status < 500) {
      throw new Error(payload.error);
    }

    // Fall back to the anon-granted Supabase RPC when the API proxy/container returns 5xx.
    const fallback = await checkAvailabilityViaSupabaseRpc(params);
    if (fallback) {
      return fallback;
    }

    throw new Error(payload.error || `Availability check failed (${res.status})`);
  } catch (err) {
    if (err instanceof TypeError) {
      const fallback = await checkAvailabilityViaSupabaseRpc(params);
      if (fallback) {
        return fallback;
      }
    }
    throw err;
  }
}

function getOrCreateSubmissionIdempotencyKey(teamName: string, transactionId: string): string {
  const storageKey = `cyra-reg-idem:${teamName.trim().toLowerCase()}:${transactionId.trim()}`;
  try {
    const existing = sessionStorage.getItem(storageKey);
    if (existing) return existing;
    const created = crypto.randomUUID();
    sessionStorage.setItem(storageKey, created);
    return created;
  } catch {
    return crypto.randomUUID();
  }
}

function clearSubmissionIdempotencyKey(teamName: string, transactionId: string): void {
  const storageKey = `cyra-reg-idem:${teamName.trim().toLowerCase()}:${transactionId.trim()}`;
  try {
    sessionStorage.removeItem(storageKey);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Strictly validates that registration uploads fit inside the 2 MB limit before upload.
 */
async function validatePreparedUploadFile(file: File): Promise<File> {
  if (file.size === 0) {
    throw new Error(`Selected file "${file.name}" is empty.`);
  }
  if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
    throw new Error(`File "${file.name}" exceeds the 2 MB maximum upload size limit.`);
  }
  return file;
}

async function uploadSingleDocument(params: {
  teamId: string;
  documentType: 'college_id' | 'payment_proof';
  participantId?: string;
  idempotencyKey: string;
  file: File;
}): Promise<void> {
  const prepared = await validatePreparedUploadFile(params.file);
  const formData = new FormData();
  formData.append('documentType', params.documentType);
  if (params.participantId) {
    formData.append('participantId', params.participantId);
  }
  formData.append('idempotencyKey', params.idempotencyKey);
  formData.append('file', prepared, prepared.name);

  const res = await fetch(apiUrl(`/api/public/registrations/${params.teamId}/documents`), {
    method: 'POST',
    body: formData,
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Document transfer failed (${res.status}). Please retry.`);
  }
}

export async function submitTeamRegistration(params: {
  teamName: string;
  teamCategory: TeamCategory;
  collegeName: string;
  participants: ParticipantFormInput[];
  transactionId: string;
  paymentScreenshot: File;
  acceptedTermsAndPrivacy: boolean;
  onProgress?: (stageIndex: number, statusText: string) => void;
}): Promise<RegistrationConfirmation> {
  const idempotencyKey = getOrCreateSubmissionIdempotencyKey(
    params.teamName,
    params.transactionId
  );

  for (let i = 0; i < params.participants.length; i++) {
    const file = params.participants[i].college_id_file;
    if (!file) {
      throw new Error(`Missing college ID image for participant ${i + 1}`);
    }
    await validatePreparedUploadFile(file);
  }
  await validatePreparedUploadFile(params.paymentScreenshot);

  // Stage 0 -> 1: Prepare & secure team and participant records
  params.onProgress?.(0, 'Preparing your team for deployment...');
  const initRes = await fetch(apiUrl('/api/public/registrations/init'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      idempotencyKey,
      teamName: params.teamName.trim(),
      teamCategory: params.teamCategory,
      collegeName: params.collegeName.trim(),
      transactionId: params.transactionId.trim(),
      acceptedTermsAndPrivacy: params.acceptedTermsAndPrivacy,
      participants: params.participants.map((p, idx) => ({
        full_name: p.full_name.trim(),
        ctf_username: p.ctf_username.trim(),
        college_name: p.college_name.trim(),
        phone_number: formatIndianPhoneForStorage(p.phone_number),
        email: p.email.trim(),
        is_leader: idx === 0,
      })),
    }),
  });

  const initData = (await initRes.json().catch(() => ({}))) as {
    teamId?: string;
    participants?: Array<{ id: string; participant_order: number }>;
    uploadedDocuments?: Array<{ document_type: string; participant_id: string | null }>;
    error?: string;
  };

  if (!initRes.ok || !initData.teamId || !initData.participants) {
    throw new Error(initData.error || 'Unable to register your team right now. Please try again.');
  }

  params.onProgress?.(1, 'Securing your participant details...');

  const teamId = initData.teamId;
  const alreadyUploaded = initData.uploadedDocuments ?? [];

  // Stage 2: Transfer uploaded documents securely without exposing storage details
  for (let i = 0; i < params.participants.length; i++) {
    const p = params.participants[i];
    const participantRecord = initData.participants.find((rec) => rec.participant_order === i + 1);
    if (!participantRecord) {
      throw new Error('Participant record verification mismatch. Please try again.');
    }

    const exists = alreadyUploaded.some(
      (d) => d.document_type === 'college_id' && d.participant_id === participantRecord.id
    );
    if (exists) {
      continue;
    }

    params.onProgress?.(2, 'Transferring your documents to the battlefield...');

    await uploadSingleDocument({
      teamId,
      documentType: 'college_id',
      participantId: participantRecord.id,
      idempotencyKey: `${idempotencyKey}:college_id:${participantRecord.id}`,
      file: p.college_id_file!,
    });
  }

  const hasPaymentProof = alreadyUploaded.some((d) => d.document_type === 'payment_proof');
  if (!hasPaymentProof) {
    params.onProgress?.(2, 'Transferring your documents to the battlefield...');
    await uploadSingleDocument({
      teamId,
      documentType: 'payment_proof',
      idempotencyKey: `${idempotencyKey}:payment_proof`,
      file: params.paymentScreenshot,
    });
  }

  // Stage 3 -> 4: Verify completeness & finalize confirmation
  params.onProgress?.(3, 'Verifying your registration...');
  const completeRes = await fetch(apiUrl(`/api/public/registrations/${teamId}/complete`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });

  const confirmation = (await completeRes.json().catch(() => ({}))) as RegistrationConfirmation & {
    error?: string;
  };
  if (!completeRes.ok) {
    throw new Error(confirmation.error || 'Unable to finalize your entry. Please try again.');
  }

  params.onProgress?.(4, 'Finalizing your entry...');
  clearSubmissionIdempotencyKey(params.teamName, params.transactionId);
  return confirmation;
}
