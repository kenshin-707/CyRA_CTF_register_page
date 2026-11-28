import { CREDENTIAL_SERVICE_URL, getSupabaseClient } from '../lib/supabase';
import type {
  ParticipantFormInput,
  RegistrationConfirmation,
  TeamCategory,
} from '../lib/types';

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
}

export interface AvailabilityResult {
  team_name_taken: boolean;
  transaction_id_taken: boolean;
  taken_usernames: string[];
  taken_emails: string[];
}

export async function checkRegistrationAvailability(params: {
  teamName?: string;
  usernames?: string[];
  emails?: string[];
  transactionId?: string;
}): Promise<AvailabilityResult> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('check_registration_availability', {
    p_team_name: params.teamName ?? null,
    p_usernames: params.usernames ?? [],
    p_emails: params.emails ?? [],
    p_transaction_id: params.transactionId ?? null,
  });

  if (error) {
    throw new Error(`Availability check failed: ${error.message}`);
  }
  return data as AvailabilityResult;
}

export async function submitTeamRegistration(params: {
  teamName: string;
  teamCategory: TeamCategory;
  collegeName: string;
  participants: ParticipantFormInput[];
  transactionId: string;
  paymentScreenshot: File;
}): Promise<RegistrationConfirmation> {
  const supabase = getSupabaseClient();
  const batchId = crypto.randomUUID();

  // 1. Upload each participant's college ID card to private storage bucket
  const uploadedParticipants: Array<{
    full_name: string;
    ctf_username: string;
    college_name: string;
    phone_number: string;
    email: string;
    college_id_path: string;
    is_leader: boolean;
  }> = [];

  for (let i = 0; i < params.participants.length; i++) {
    const p = params.participants[i];
    if (!p.college_id_file) {
      throw new Error(`Missing college ID image for participant ${i + 1}`);
    }
    const idPath = `registrations/${batchId}/member-${i + 1}-${sanitizeFilename(p.college_id_file.name)}`;
    const { error: uploadErr } = await supabase.storage
      .from('college-ids')
      .upload(idPath, p.college_id_file, {
        cacheControl: '3600',
        contentType: p.college_id_file.type,
        upsert: false,
      });

    if (uploadErr) {
      throw new Error(`College ID upload failed for ${p.full_name}: ${uploadErr.message}`);
    }

    uploadedParticipants.push({
      full_name: p.full_name.trim(),
      ctf_username: p.ctf_username.trim(),
      college_name: p.college_name.trim(),
      phone_number: p.phone_number.trim(),
      email: p.email.trim(),
      college_id_path: idPath,
      is_leader: i === 0,
    });
  }

  // 2. Upload payment screenshot to private storage bucket
  const paymentPath = `registrations/${batchId}/payment-${sanitizeFilename(params.paymentScreenshot.name)}`;
  const { error: payUploadErr } = await supabase.storage
    .from('payment-screenshots')
    .upload(paymentPath, params.paymentScreenshot, {
      cacheControl: '3600',
      contentType: params.paymentScreenshot.type,
      upsert: false,
    });

  if (payUploadErr) {
    throw new Error(`Payment screenshot upload failed: ${payUploadErr.message}`);
  }

  // 3. Call server-side PostgreSQL RPC which calculates fee = participantCount * 250
  const { data, error: rpcErr } = await supabase.rpc('register_team', {
    p_team_name: params.teamName.trim(),
    p_team_category: params.teamCategory,
    p_college_name: params.collegeName.trim(),
    p_transaction_id: params.transactionId.trim(),
    p_screenshot_path: paymentPath,
    p_participants: uploadedParticipants,
  });

  if (rpcErr) {
    throw new Error(rpcErr.message);
  }

  const confirmation = data as RegistrationConfirmation;

  // 4. Trigger registration acknowledgement email via the separate credential/email service
  try {
    const emailRes = await fetch(`${CREDENTIAL_SERVICE_URL}/api/emails/acknowledgement`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        teamId: confirmation.team_id,
        registrationReference: confirmation.registration_reference,
      }),
    });
    confirmation.acknowledgement_sent = emailRes.ok;
  } catch {
    confirmation.acknowledgement_sent = false;
  }

  return confirmation;
}
