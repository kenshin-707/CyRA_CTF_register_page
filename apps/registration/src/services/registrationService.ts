import { apiUrl, tryGetSupabaseClient } from '../lib/supabase';
import type {
  ParticipantFormInput,
  RegistrationConfirmation,
  TeamCategory,
} from '../lib/types';

const APPS_SCRIPT_RAW_LIMIT_BYTES = 3670016; // 3.5 MB raw (~4.7 MB base64 JSON)
const IMAGE_AUTO_OPTIMIZE_THRESHOLD = 2 * 1024 * 1024; // 2 MB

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

export async function checkRegistrationAvailability(params: {
  teamName?: string;
  usernames?: string[];
  emails?: string[];
  transactionId?: string;
}): Promise<AvailabilityResult> {
  try {
    const res = await fetch(apiUrl('/api/public/check-availability'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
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
 * Optimizes large camera photos on client canvas so payloads stay safely under
 * Vercel 4.5 MB & Google Apps Script base64 payload ceilings without sacrificing legibility.
 */
async function prepareFileForAppsScriptUpload(file: File): Promise<File> {
  if (file.type === 'application/pdf') {
    if (file.size > APPS_SCRIPT_RAW_LIMIT_BYTES) {
      throw new Error(
        `PDF "${file.name}" exceeds the 3.5 MB limit required by Google Apps Script storage. Please compress the PDF or upload a clear JPG/PNG screenshot.`
      );
    }
    return file;
  }

  if (file.size <= IMAGE_AUTO_OPTIMIZE_THRESHOLD || typeof document === 'undefined') {
    return file;
  }

  try {
    const imgUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Unable to read image for optimization'));
      el.src = imgUrl;
    });
    URL.revokeObjectURL(imgUrl);

    const maxDim = 1800;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const outMime = file.type === 'image/png' ? 'image/jpeg' : file.type;
    const outExt = outMime === 'image/webp' ? 'webp' : 'jpg';
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, outMime, 0.85)
    );
    if (!blob || blob.size >= file.size) {
      if (file.size > APPS_SCRIPT_RAW_LIMIT_BYTES) {
        throw new Error(`Image "${file.name}" exceeds 3.5 MB Apps Script limit.`);
      }
      return file;
    }

    const base = file.name.replace(/\.[^.]+$/, '');
    return new File([blob], `${base}.${outExt}`, { type: outMime });
  } catch {
    if (file.size > APPS_SCRIPT_RAW_LIMIT_BYTES) {
      throw new Error(`File "${file.name}" exceeds 3.5 MB Apps Script upload limit.`);
    }
    return file;
  }
}

async function uploadSingleDocument(params: {
  teamId: string;
  documentType: 'college_id' | 'payment_proof';
  participantId?: string;
  idempotencyKey: string;
  file: File;
}): Promise<void> {
  const prepared = await prepareFileForAppsScriptUpload(params.file);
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
    throw new Error(data.error || `Document upload failed (${res.status})`);
  }
}

export async function submitTeamRegistration(params: {
  teamName: string;
  teamCategory: TeamCategory;
  collegeName: string;
  participants: ParticipantFormInput[];
  transactionId: string;
  paymentScreenshot: File;
  onProgress?: (statusText: string) => void;
}): Promise<RegistrationConfirmation> {
  const idempotencyKey = getOrCreateSubmissionIdempotencyKey(
    params.teamName,
    params.transactionId
  );

  for (let i = 0; i < params.participants.length; i++) {
    if (!params.participants[i].college_id_file) {
      throw new Error(`Missing college ID image for participant ${i + 1}`);
    }
  }

  // Step 1: Validate metadata/fee on backend, create or resume registration record & Apps Script folders
  params.onProgress?.('Validating team & initializing Google Drive folders...');
  const initRes = await fetch(apiUrl('/api/public/registrations/init'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      idempotencyKey,
      teamName: params.teamName.trim(),
      teamCategory: params.teamCategory,
      collegeName: params.collegeName.trim(),
      transactionId: params.transactionId.trim(),
      participants: params.participants.map((p, idx) => ({
        full_name: p.full_name.trim(),
        ctf_username: p.ctf_username.trim(),
        college_name: p.college_name.trim(),
        phone_number: p.phone_number.trim(),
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
    throw new Error(initData.error || `Failed to initialize registration (${initRes.status})`);
  }

  const teamId = initData.teamId;
  const alreadyUploaded = initData.uploadedDocuments ?? [];

  // Step 2: Upload each participant's College ID (skipping any already uploaded on retry)
  for (let i = 0; i < params.participants.length; i++) {
    const p = params.participants[i];
    const participantRecord = initData.participants.find((rec) => rec.participant_order === i + 1);
    if (!participantRecord) {
      throw new Error(`Participant slot ${i + 1} mismatch from backend`);
    }

    const existsOnDrive = alreadyUploaded.some(
      (d) => d.document_type === 'college_id' && d.participant_id === participantRecord.id
    );
    if (existsOnDrive) {
      continue;
    }

    params.onProgress?.(
      `Uploading college ID ${i + 1} of ${params.participants.length} to private Drive...`
    );

    await uploadSingleDocument({
      teamId,
      documentType: 'college_id',
      participantId: participantRecord.id,
      idempotencyKey: `${idempotencyKey}:college_id:${participantRecord.id}`,
      file: p.college_id_file!,
    });
  }

  // Step 3: Upload payment proof if not already uploaded on earlier retry
  const hasPaymentProof = alreadyUploaded.some((d) => d.document_type === 'payment_proof');
  if (!hasPaymentProof) {
    params.onProgress?.('Uploading payment screenshot to private Drive...');
    await uploadSingleDocument({
      teamId,
      documentType: 'payment_proof',
      idempotencyKey: `${idempotencyKey}:payment_proof`,
      file: params.paymentScreenshot,
    });
  }

  // Step 4: Verify completeness on backend, confirm registration, generate & email CTF credentials
  params.onProgress?.('Confirming registration & sending CTF credentials...');
  const completeRes = await fetch(apiUrl(`/api/public/registrations/${teamId}/complete`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });

  const confirmation = (await completeRes.json().catch(() => ({}))) as RegistrationConfirmation & {
    error?: string;
  };
  if (!completeRes.ok) {
    throw new Error(confirmation.error || `Failed to finalize registration (${completeRes.status})`);
  }

  clearSubmissionIdempotencyKey(params.teamName, params.transactionId);
  return confirmation;
}
