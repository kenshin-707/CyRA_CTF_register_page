export type TeamCategory = 'internal' | 'external';
export type PaymentStatus = 'pending_verification' | 'approved' | 'rejected';
export type RegistrationStatus = 'pending_verification' | 'approved' | 'rejected';
export type CredentialStatus = 'pending' | 'credentials_generated';
export type EmailDeliveryStatus = 'pending' | 'email_sent' | 'email_failed';
export type PlatformProvisioningStatus = 'platform_account_pending' | 'platform_account_provisioned';
export type AdminRole = 'super_admin' | 'admin' | 'reviewer';

export interface EventConfig {
  id: string;
  event_name: string;
  event_year: number;
  registration_open: boolean;
  registration_closes_at: string;
  qualifiers_start_at: string;
  qualifiers_end_at: string;
  finals_start_at: string;
  finals_end_at: string;
  award_ceremony_start_at: string;
  award_ceremony_end_at: string;
  award_venue: string;
  min_team_size: number;
  max_team_size: number;
  fee_per_participant_inr: number;
  payment_qr_path: string;
  payment_upi_id: string | null;
  payment_instructions: string | null;
  ctf_platform_url: string | null;
}

export interface ParticipantFormInput {
  full_name: string;
  ctf_username: string;
  college_name: string;
  phone_number: string;
  email: string;
  is_leader: boolean;
  college_id_file: File | null;
  college_id_path?: string;
}

export interface RegistrationConfirmation {
  team_id: string;
  registration_reference: string;
  team_name: string;
  team_category: TeamCategory;
  team_size: number;
  expected_amount_inr: number;
  payment_status: PaymentStatus;
  registration_status: RegistrationStatus;
  leader_email: string;
  leader_name: string;
  acknowledgement_sent?: boolean;
}

export interface TeamRecord {
  id: string;
  registration_reference: string;
  team_name: string;
  team_category: TeamCategory;
  team_size: number;
  college_name: string;
  leader_name: string;
  leader_email: string;
  leader_phone: string;
  transaction_id: string;
  expected_amount_inr: number;
  payment_status: PaymentStatus;
  registration_status: RegistrationStatus;
  review_notes: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  participants?: ParticipantRecord[];
  payments?: PaymentRecord | PaymentRecord[];
}

export interface ParticipantRecord {
  id: string;
  team_id: string;
  full_name: string;
  ctf_username: string;
  college_name: string;
  phone_number: string;
  email: string;
  college_id_path: string;
  is_leader: boolean;
  participant_order: number;
  created_at: string;
}

export interface PaymentRecord {
  id: string;
  team_id: string;
  transaction_id: string;
  amount_inr: number;
  screenshot_path: string;
  verification_status: PaymentStatus;
  verification_notes: string | null;
  verified_by: string | null;
  verified_at: string | null;
  created_at: string;
}

export interface CredentialStatusRecord {
  id: string;
  participant_id: string;
  team_id: string;
  platform_username: string;
  encryption_key_version: string;
  credential_status: CredentialStatus;
  email_delivery_status: EmailDeliveryStatus;
  platform_provisioning_status: PlatformProvisioningStatus;
  email_attempts: number;
  last_email_error: string | null;
  generated_at: string;
  email_sent_at: string | null;
  provisioned_at: string | null;
  participants: {
    full_name: string;
    email: string;
    college_name: string;
    is_leader: boolean;
  };
  teams: {
    registration_reference: string;
    team_name: string;
    team_category: TeamCategory;
    registration_status: RegistrationStatus;
  };
}

export interface InternalAwardRecord {
  id: string;
  award_title: string;
  award_description: string | null;
  rank_position: number | null;
  prize_details: string | null;
  team_id: string | null;
  participant_id: string | null;
  awarded_at: string | null;
  created_at: string;
}

export interface RegistrationHistoryRecord {
  id: string;
  team_id: string;
  action: string;
  previous_status: string | null;
  new_status: string | null;
  notes: string | null;
  actor_email: string | null;
  created_at: string;
}

export interface CredentialExportAuditLog {
  id: string;
  exported_by: string;
  exporter_email: string;
  export_reason: string;
  record_count: number;
  filter_summary: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
}

export interface AdminUserRecord {
  id: string;
  email: string;
  full_name: string;
  role: AdminRole;
  is_active: boolean;
  created_at?: string;
}
