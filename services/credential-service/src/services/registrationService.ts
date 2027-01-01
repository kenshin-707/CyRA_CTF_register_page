import {publicSchedule,windowState,type Schedule} from '../lib/schedule.js';
import { freshSchema } from '../config/schema.js';
import { getSupabaseAdmin } from '../config/supabase.js';
export const MAX_PARTICIPANT_CAPACITY = 2000;

export interface CapacityDecision {
  allowed: boolean;
  exceedsViaFinalTeamGrace: boolean;
  currentParticipants: number;
  maxParticipants: number;
  remainingBefore: number;
  projectedParticipants: number;
  reason?: string;
}

/**
 * Enforces the 2,000-participant capacity limit with final-team grace:
 * If registered participants are strictly under 2,000 (including 1997–1999),
 * the incoming final team (up to 4 members) is allowed even if its size pushes total > 2,000.
 * Once currentParticipants >= 2,000, all subsequent teams are rejected.
 */
export function evaluateParticipantCapacity(params: {
  currentParticipants: number;
  incomingTeamSize: number;
  maxParticipants?: number;
}): CapacityDecision {
  const maxParticipants = params.maxParticipants ?? MAX_PARTICIPANT_CAPACITY;
  const remainingBefore = Math.max(0, maxParticipants - params.currentParticipants);
  const projectedParticipants = params.currentParticipants + params.incomingTeamSize;

  if (params.currentParticipants >= maxParticipants) {
    return {
      allowed: false,
      exceedsViaFinalTeamGrace: false,
      currentParticipants: params.currentParticipants,
      maxParticipants,
      remainingBefore: 0,
      projectedParticipants,
      reason: `Registration capacity limit (${maxParticipants.toLocaleString()} participants) has been reached`,
    };
  }

  return {
    allowed: true,
    exceedsViaFinalTeamGrace: projectedParticipants > maxParticipants,
    currentParticipants: params.currentParticipants,
    maxParticipants,
    remainingBefore,
    projectedParticipants,
  };
}

export type RegistrationClosureReason =
  | 'open'
  | 'manual_closed'
  | 'deadline_reached'
  | 'capacity_reached';

export async function getCentralizedRegistrationStatus() {
  const supabase = getSupabaseAdmin();

  const [{ data: cfgRaw, error: configError }, { data: teams, error: teamsErr }] = await Promise.all([
    supabase.from('event_config').select('*').limit(1).maybeSingle(),
    freshSchema() ? supabase.rpc('get_admin_dashboard_summary') : supabase
      .from('teams')
      .select('team_size')
      .neq('registration_status', 'rejected')
      .in('upload_status', ['submitted', 'payment_pending', 'payment_verified']),
  ]);

  if (configError || !cfgRaw) throw new Error('Event configuration unavailable');
  if (teamsErr) {
    throw new Error(`Failed to load registration stats: ${teamsErr.message}`);
  }

  const activeTeams: {team_size:number}[] = Array.isArray(teams) ? teams : [];
  const totalTeams = freshSchema() ? Number(teams.total_teams) : activeTeams.length;
  const totalParticipants = freshSchema() ? Number(teams.total_participants) : activeTeams.reduce((sum, row) => sum + Number(row.team_size ?? 0), 0);
  return registrationStatusFor(cfgRaw,totalTeams,totalParticipants);
}

export function registrationStatusFor(cfgRaw: Schedule & {
  registration_open?:boolean;
  closure_reason?:RegistrationClosureReason;
  closed_at?:string|null;
  max_team_size?:number;
}, totalTeams:number, totalParticipants:number) {
  if(!Number.isSafeInteger(totalTeams)||!Number.isSafeInteger(totalParticipants)||totalParticipants<0||totalTeams<0)
    throw new Error('Invalid registration counts');
  const config=cfgRaw;
  const maxTeamSize = Number(config?.max_team_size ?? 4);
  const closesAtStr = String(config?.registration_closes_at ?? '');
  const deadlineMs = Date.parse(closesAtStr);
  const isDeadlinePassed = Number.isFinite(deadlineMs) && Date.now() > deadlineMs;
  const isCapacityReached = totalParticipants >= MAX_PARTICIPANT_CAPACITY;

  const storedReason = config?.closure_reason;
  const isExplicitlyManualClosed =
    storedReason === 'manual_closed' ||
    (config?.registration_open === false &&
      storedReason !== 'deadline_reached' &&
      storedReason !== 'capacity_reached');

  let effectiveReason: RegistrationClosureReason = 'open';
  if (isExplicitlyManualClosed || !Number.isFinite(deadlineMs) || windowState(cfgRaw)==='manual_closed') {
    // Manual closure takes absolute precedence and never auto-reopens
    effectiveReason = 'manual_closed';
  } else if (isDeadlinePassed) {
    effectiveReason = 'deadline_reached';
  } else if (isCapacityReached) {
    effectiveReason = 'capacity_reached';
  } else if (config?.registration_open !== true || storedReason !== 'open') {
    effectiveReason = storedReason && storedReason !== 'open' ? storedReason : 'manual_closed';
  }


  if (effectiveReason === 'manual_closed') {
    return {
      registration_status: 'manual_closed' as const,
      status_label: 'CLOSED',
      closure_reason: 'manual_closed' as const,
      closed_at: config?.closed_at ?? null,
      show_counts: false,
      total_teams: null,
      total_participants: null,
      max_participants: MAX_PARTICIPANT_CAPACITY,
      remaining_participants: null,
      min_remaining_teams: null,
      max_remaining_teams: null,
      final_team_grace_active: false,
      capacity_reached: false,
      registration_open: false,
      registration_closes_at: closesAtStr,
      schedule: publicSchedule(cfgRaw),
      max_team_size: maxTeamSize,
      raw_total_participants: totalParticipants,
    };
  }

  const remainingParticipants = Math.max(0, MAX_PARTICIPANT_CAPACITY - totalParticipants);
  const statusLabel = effectiveReason === 'open' ? 'OPEN' : 'CLOSED';

  return {
    registration_status: effectiveReason,
    status_label: statusLabel,
    closure_reason: effectiveReason,
    closed_at: effectiveReason === 'open' ? null : (config?.closed_at ?? null),
    show_counts: true,
    total_teams: totalTeams,
    total_participants: totalParticipants,
    max_participants: MAX_PARTICIPANT_CAPACITY,
    remaining_participants: remainingParticipants,
    min_remaining_teams: isCapacityReached ? 0 : Math.ceil(remainingParticipants / maxTeamSize),
    max_remaining_teams: isCapacityReached ? 0 : remainingParticipants,
    final_team_grace_active:
      effectiveReason === 'open' &&
      totalParticipants >= MAX_PARTICIPANT_CAPACITY - 3 &&
      totalParticipants < MAX_PARTICIPANT_CAPACITY,
    capacity_reached: isCapacityReached,
    registration_open: effectiveReason === 'open',
    registration_closes_at: closesAtStr,
      schedule: publicSchedule(cfgRaw),
    max_team_size: maxTeamSize,
    raw_total_participants: totalParticipants,
  };
}

export async function checkRegistrationAvailability(params: {
  teamName?: string;
  usernames?: string[];
  emails?: string[];
}) {
  const supabase = getSupabaseAdmin();
  const cleanTeam = params.teamName?.trim() || null;
  const cleanUsernames = (params.usernames ?? []).map((u) => u.trim().toLowerCase()).filter(Boolean);
  const cleanEmails = (params.emails ?? []).map((e) => e.trim().toLowerCase()).filter(Boolean);


  const { data, error } = await supabase.rpc('check_registration_availability', {
    p_team_name: cleanTeam,
    p_usernames: cleanUsernames,
    p_emails: cleanEmails,
  }).abortSignal(AbortSignal.timeout(3500));

  if (error) {
    throw new Error(`Availability check failed: ${error.message}`);
  }

  const raw = data as {
    team_name_taken: boolean;
    transaction_id_taken: boolean;
    taken_usernames: string[];
    taken_emails: string[];
  };

  if (typeof raw?.team_name_taken !== 'boolean' || !Array.isArray(raw.taken_usernames) || !Array.isArray(raw.taken_emails)) {
    throw Error('Invalid availability response');
  }
  // Defense in depth: return only lowercased inputs that matched, never raw DB strings/PII
  const takenUsernameSet = new Set((raw.taken_usernames ?? []).map((u) => u.trim().toLowerCase()));
  const takenEmailSet = new Set((raw.taken_emails ?? []).map((e) => e.trim().toLowerCase()));

  return {
    team_name_taken: Boolean(raw.team_name_taken),
    transaction_id_taken: Boolean(raw.transaction_id_taken),
    taken_usernames: cleanUsernames.filter((u) => takenUsernameSet.has(u)),
    taken_emails: cleanEmails.filter((e) => takenEmailSet.has(e)),
  };
}
