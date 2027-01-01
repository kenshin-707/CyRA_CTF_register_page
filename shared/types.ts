export type TeamCategory = 'internal' | 'external';
export type PaymentStatus = 'pending_verification' | 'approved' | 'rejected';
export type RegistrationStatus = 'pending_verification' | 'approved' | 'rejected';
export type TeamUploadStatus =
  | 'pending'
  | 'uploading'
  | 'upload_failed'
  | 'submitted'
  | 'payment_pending'
  | 'payment_verified';
export type DocumentType = 'college_id' | 'payment_proof' | 'additional_document';
export type DocumentUploadStatus = 'pending' | 'uploading' | 'upload_failed' | 'uploaded' | 'replaced';
export type DocumentVerificationStatus = 'pending' | 'verified' | 'rejected';
export type CredentialStatus = 'pending' | 'credentials_generated';
export type EmailDeliveryStatus = 'pending' | 'email_sent' | 'email_failed';
export type PlatformProvisioningStatus = 'platform_account_pending' | 'platform_account_provisioned';
export type AdminRole = 'super_admin' | 'admin' | 'reviewer';

export type RegistrationClosureReason =
  | 'open'
  | 'manual_closed'
  | 'deadline_reached'
  | 'capacity_reached';

export type TimelineEventKey =
  | 'registration_opens'
  | 'registration_closes'
  | 'online_qualifiers_start'
  | 'online_qualifiers_end'
  | 'offline_finals'
  | 'award_ceremony';

export interface TimelineEventItem {
  key: TimelineEventKey;
  title: string;
  date: string; // YYYY-MM-DD
  start_time: string; // HH:MM or ''
  end_time: string; // HH:MM or ''
  badge: string;
  description: string;
  display_order: number;
  visible: boolean;
}

export interface PublicRegistrationStats {
  schedule?: Partial<EventConfig>;
  registration_status: RegistrationClosureReason;
  status_label: string;
  closure_reason: RegistrationClosureReason;
  closed_at: string | null;
  show_counts: boolean;
  total_teams: number | null;
  total_participants: number | null;
  max_participants: number;
  remaining_participants: number | null;
  min_remaining_teams: number | null;
  max_remaining_teams: number | null;
  final_team_grace_active: boolean;
  capacity_reached: boolean;
  registration_open: boolean;
  registration_closes_at: string;
}

export interface EventConfig {
  registration_opens_at?: string;
  id: string;
  event_name: string;
  event_year: number;
  registration_open: boolean;
  closure_reason?: RegistrationClosureReason;
  closed_at?: string | null;
  outgoing_emails_enabled?: boolean;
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
  contact_email?: string | null;
  contact_phone?: string | null;
  discord_invite_url?: string | null;
  student_coordinator_1_name?: string | null;
  student_coordinator_1_phone?: string | null;
  student_coordinator_1_email?: string | null;
  student_coordinator_2_name?: string | null;
  student_coordinator_2_phone?: string | null;
  student_coordinator_2_email?: string | null;
  staff_coordinator_name?: string | null;
  staff_coordinator_phone?: string | null;
  staff_coordinator_email?: string | null;
  timeline_events?: TimelineEventItem[] | null;
  timeline_updated_at?: string | null;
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

export interface RegistrationConfirmationParticipant {
  full_name: string;
  ctf_username: string;
  college_name: string;
  is_leader: boolean;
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
  participants?: RegistrationConfirmationParticipant[];
  acknowledgement_sent?: boolean;
  acknowledgement_queued?: boolean;
  credentials_generated?: number;
  credentials_emails_sent?: number;
  credentials_emails_failed?: number;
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
  upload_status?: TeamUploadStatus;
  drive_folder_id?: string | null;
  review_notes: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  participants?: ParticipantRecord[];
  payments?: PaymentRecord | PaymentRecord[];
  registration_documents?: RegistrationDocumentRecord[];
}

export interface RegistrationDocumentRecord {
  id: string;
  registration_reference: string;
  team_id: string;
  participant_id: string | null;
  document_type: DocumentType;
  original_file_name: string;
  storage_file_name: string;
  drive_file_id: string | null;
  drive_parent_folder_id: string | null;
  mime_type: string;
  file_size: number;
  upload_status: DocumentUploadStatus;
  verification_status: DocumentVerificationStatus;
  idempotency_key: string;
  notes: string | null;
  last_error?: string | null;
  replaced_by: string | null;
  archived_drive_file_id?: string | null;
  uploaded_at: string;
  verified_by: string | null;
  verified_at: string | null;
  updated_at: string;
  teams?: {
    registration_reference: string;
    team_name: string;
    team_category: TeamCategory;
    payment_status: PaymentStatus;
    registration_status: RegistrationStatus;
    upload_status?: TeamUploadStatus;
  };
  participants?: {
    full_name: string;
    ctf_username: string;
    email: string;
    is_leader: boolean;
    participant_order: number;
  } | null;
}

export interface AdminAuditLogRecord {
  id: string;
  actor_id: string | null;
  actor_email: string;
  action: string;
  target_type: string;
  target_id: string | null;
  details: Record<string, unknown>;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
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

export interface EmailQueueSummary {
  daily_limit: number;
  sent_today: number;
  remaining_today: number | null;
  deferred: number;
  uncertain: number;
  relay_health: 'migration required' | 'disabled' | 'healthy' | 'unavailable';
  queued: number;
  processing: number;
  failed: number;
  total_sent: number;
  outgoing_emails_enabled?: boolean;
}

export interface AdminDashboardSummary {
  total_teams: number;
  active_teams: number;
  total_participants: number;
  all_participants: number;
  internal_teams: number;
  external_teams: number;
  pending_payments: number;
  approved_registrations: number;
  rejected_registrations: number;
  failed_uploads: number;
  verified_revenue_inr: number;
  credentials_generated: number;
  emails_sent: number;
  emails_failed: number;
  emails_pending: number;
  platform_provisioned: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface EmailAuditRecord {
  id: string;
  team_id: string | null;
  participant_id: string | null;
  email_type: 'registration_acknowledgement' | 'ctf_credentials';
  recipient_email: string;
  status: 'queued' | 'processing' | 'sent' | 'failed' | 'deferred' | 'uncertain';
  attempts: number;
  resend_message_id: string | null;
  last_error: string | null;
  scheduled_for: string;
  sent_at: string | null;
  created_at: string;
  teams?: {
    registration_reference: string;
    team_name: string;
    team_category: TeamCategory;
    leader_name: string;
  } | null;
}
