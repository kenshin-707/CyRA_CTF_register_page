import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  ImagePlus,
  Loader2,
  Mail,
  Pencil,
  QrCode,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  calculateRegistrationFee,
  FEE_PER_PARTICIPANT_INR,
  HOST_COLLEGE_NAME,
} from '../lib/constants';
import { isSupabaseConfigured } from '../lib/supabase';
import type {
  EventConfig,
  ParticipantFormInput,
  PublicRegistrationStats,
  RegistrationConfirmation,
  TeamCategory,
} from '../lib/types';
import {
  checkRegistrationAvailability,
  submitTeamRegistration,
} from '../services/registrationService';
import { validateParticipantsStep, validatePaymentStep } from './validation';

interface RegistrationWizardProps {
  config: EventConfig;
  stats?: PublicRegistrationStats | null;
}

const STEPS = [
  { num: 1, code: '01', title: 'Team category' },
  { num: 2, code: '02', title: 'Team size' },
  { num: 3, code: '03', title: 'Participants' },
  { num: 4, code: '04', title: 'Payment' },
  { num: 5, code: '05', title: 'Review details' },
] as const;

function makeEmptyParticipant(isLeader: boolean, defaultCollege: string): ParticipantFormInput {
  return {
    full_name: '',
    ctf_username: '',
    college_name: defaultCollege,
    phone_number: '',
    email: '',
    is_leader: isLeader,
    college_id_file: null,
  };
}

const INPUT_CLASS =
  'mt-1.5 w-full rounded-lg border border-slate-300/80 bg-white/85 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 transition-colors duration-150 focus:border-[#C80858] focus:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/25 dark:border-white/15 dark:bg-[#0B0A12]/80 dark:text-[#F5F1FF] dark:placeholder:text-[#8E8A9E] dark:focus:border-[#E11D6D] dark:focus:bg-[#0B0A12]/95 dark:focus-visible:ring-[#E11D6D]/30';

export function RegistrationWizard({ config, stats }: RegistrationWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [teamCategory, setTeamCategory] = useState<TeamCategory>('external');
  const [teamName, setTeamName] = useState('');
  const [collegeName, setCollegeName] = useState('');
  const [teamSize, setTeamSize] = useState<number>(2);
  const [participants, setParticipants] = useState<ParticipantFormInput[]>(() => [
    makeEmptyParticipant(true, ''),
    makeEmptyParticipant(false, ''),
  ]);
  const [transactionId, setTransactionId] = useState('');
  const [paymentScreenshot, setPaymentScreenshot] = useState<File | null>(null);
  const [confirmedAccuracy, setConfirmedAccuracy] = useState(false);
  const [qrImageFailed, setQrImageFailed] = useState(false);

  const [errors, setErrors] = useState<string[]>([]);
  const [checking, setChecking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadStatusText, setUploadStatusText] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<RegistrationConfirmation | null>(null);

  const calculatedTotal = useMemo(() => calculateRegistrationFee(teamSize), [teamSize]);

  const isCapacityFull = Boolean(stats?.capacity_reached);
  const isFinalTeamGrace = Boolean(stats?.final_team_grace_active);
  const isDeadlinePassed = Date.now() > Date.parse(config.registration_closes_at);
  const isClosed = !config.registration_open || isDeadlinePassed || isCapacityFull;

  const handleCategoryChange = (cat: TeamCategory) => {
    setTeamCategory(cat);
    const defaultCollege = cat === 'internal' ? HOST_COLLEGE_NAME : '';
    setCollegeName(defaultCollege);
    setParticipants((prev) =>
      prev.map((p) => ({
        ...p,
        college_name:
          cat === 'internal'
            ? HOST_COLLEGE_NAME
            : p.college_name === HOST_COLLEGE_NAME
              ? ''
              : p.college_name,
      }))
    );
  };

  const handleTeamSizeChange = (newSize: number) => {
    setTeamSize(newSize);
    const defaultCollege = teamCategory === 'internal' ? HOST_COLLEGE_NAME : collegeName;
    setParticipants((prev) => {
      const next: ParticipantFormInput[] = [];
      for (let i = 0; i < newSize; i++) {
        if (prev[i]) {
          next.push({ ...prev[i], is_leader: i === 0 });
        } else {
          next.push(makeEmptyParticipant(i === 0, defaultCollege));
        }
      }
      return next;
    });
  };

  const updateParticipant = (index: number, patch: Partial<ParticipantFormInput>) => {
    setParticipants((prev) => prev.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  };

  const goNext = async () => {
    setErrors([]);

    if (step === 1) {
      const stepErrors: string[] = [];
      if (teamName.trim().length < 2) {
        stepErrors.push('Team name must be at least 2 characters');
      }
      const effectiveCollege = teamCategory === 'internal' ? HOST_COLLEGE_NAME : collegeName.trim();
      if (effectiveCollege.length < 3) {
        stepErrors.push('Primary college name is required');
      }
      if (stepErrors.length > 0) {
        setErrors(stepErrors);
        return;
      }

      if (isSupabaseConfigured) {
        setChecking(true);
        try {
          const avail = await checkRegistrationAvailability({ teamName: teamName.trim() });
          if (avail.team_name_taken) {
            setErrors([`Team name "${teamName.trim()}" is already registered. Choose another name.`]);
            return;
          }
        } catch (err) {
          setErrors([err instanceof Error ? err.message : 'Unable to verify team name']);
          return;
        } finally {
          setChecking(false);
        }
      }

      setParticipants((prev) =>
        prev.map((p) => ({
          ...p,
          college_name: p.college_name.trim() ? p.college_name : effectiveCollege,
        }))
      );
      setStep(2);
      return;
    }

    if (step === 2) {
      setStep(3);
      return;
    }

    if (step === 3) {
      const stepErrors = validateParticipantsStep(participants);
      if (stepErrors.length > 0) {
        setErrors(stepErrors);
        return;
      }

      if (isSupabaseConfigured) {
        setChecking(true);
        try {
          const avail = await checkRegistrationAvailability({
            usernames: participants.map((p) => p.ctf_username.trim()),
            emails: participants.map((p) => p.email.trim()),
          });

          const dupErrors: string[] = [];
          if (avail.taken_usernames.length > 0) {
            dupErrors.push(`CTF username(s) already registered: ${avail.taken_usernames.join(', ')}`);
          }
          if (avail.taken_emails.length > 0) {
            dupErrors.push(`Email address(es) already registered: ${avail.taken_emails.join(', ')}`);
          }
          if (dupErrors.length > 0) {
            setErrors(dupErrors);
            return;
          }
        } catch (err) {
          setErrors([err instanceof Error ? err.message : 'Unable to check participant uniqueness']);
          return;
        } finally {
          setChecking(false);
        }
      }

      setStep(4);
      return;
    }

    if (step === 4) {
      const stepErrors = validatePaymentStep(transactionId, paymentScreenshot, true);
      if (stepErrors.length > 0) {
        setErrors(stepErrors);
        return;
      }

      if (isSupabaseConfigured) {
        setChecking(true);
        try {
          const avail = await checkRegistrationAvailability({
            transactionId: transactionId.trim(),
          });
          if (avail.transaction_id_taken) {
            setErrors(['Transaction ID has already been used']);
            return;
          }
        } catch (err) {
          setErrors([err instanceof Error ? err.message : 'Unable to verify transaction ID']);
          return;
        } finally {
          setChecking(false);
        }
      }

      setStep(5);
    }
  };

  const handleSubmit = async () => {
    setErrors([]);
    const stepErrors = validatePaymentStep(transactionId, paymentScreenshot, confirmedAccuracy);
    if (stepErrors.length > 0) {
      setErrors(stepErrors);
      return;
    }

    if (!isSupabaseConfigured) {
      setErrors([
        'Supabase environment variables (VITE_SUPABASE_*) are not configured yet.',
      ]);
      return;
    }

    setSubmitting(true);
    setUploadStatusText('Validating registration availability...');
    try {
      const avail = await checkRegistrationAvailability({
        teamName: teamName.trim(),
        usernames: participants.map((p) => p.ctf_username.trim()),
        emails: participants.map((p) => p.email.trim()),
        transactionId: transactionId.trim(),
      });

      const conflictErrors: string[] = [];
      if (avail.team_name_taken) conflictErrors.push('Team name is already registered');
      if (avail.transaction_id_taken) conflictErrors.push('Transaction ID has already been used');
      if (avail.taken_usernames.length > 0) {
        conflictErrors.push(`Taken usernames: ${avail.taken_usernames.join(', ')}`);
      }
      if (avail.taken_emails.length > 0) {
        conflictErrors.push(`Taken emails: ${avail.taken_emails.join(', ')}`);
      }
      if (conflictErrors.length > 0) {
        setErrors(conflictErrors);
        setSubmitting(false);
        setUploadStatusText(null);
        return;
      }

      const result = await submitTeamRegistration({
        teamName,
        teamCategory,
        collegeName: teamCategory === 'internal' ? HOST_COLLEGE_NAME : collegeName,
        participants,
        transactionId,
        paymentScreenshot: paymentScreenshot!,
        onProgress: (msg) => setUploadStatusText(msg),
      });

      setConfirmation(result);
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Registration submission failed']);
    } finally {
      setSubmitting(false);
      setUploadStatusText(null);
    }
  };

  if (confirmation) {
    return (
      <div className="rounded-2xl border border-white/60 bg-white/65 p-6 shadow-lg backdrop-blur-xl dark:border-white/15 dark:bg-[#11101B]/65 sm:p-8">
        <div className="flex items-start gap-4 border-b border-slate-200 pb-6 dark:border-white/10">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-5 w-5" strokeWidth={1.5} />
          </div>
          <div>
            <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              Registration confirmed
            </p>
            <h2 className="mt-1 font-mono text-2xl font-semibold tabular-nums tracking-tight text-slate-900 dark:text-[#F5F1FF]">
              {confirmation.registration_reference}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-[#B8B4C8]">
              Keep this reference code for competition check-in and support
            </p>
          </div>
        </div>

        <dl className="mt-6 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-slate-50/70 px-4 text-sm dark:divide-white/10 dark:border-white/10 dark:bg-[#0B0A12]">
          <div className="flex items-center justify-between py-3">
            <dt className="text-slate-500 dark:text-[#8E8A9E]">Team name</dt>
            <dd className="font-medium text-slate-900 dark:text-[#F5F1FF]">{confirmation.team_name}</dd>
          </div>
          <div className="flex items-center justify-between py-3">
            <dt className="text-slate-500 dark:text-[#8E8A9E]">Category</dt>
            <dd className="font-medium text-slate-900 dark:text-[#F5F1FF]">
              {confirmation.team_category === 'internal' ? 'Internal team' : 'External team'}
            </dd>
          </div>
          <div className="flex items-center justify-between py-3">
            <dt className="text-slate-500 dark:text-[#8E8A9E]">Participants</dt>
            <dd className="font-mono tabular-nums text-slate-900 dark:text-[#F5F1FF]">
              {confirmation.team_size}
            </dd>
          </div>
          <div className="flex items-center justify-between py-3">
            <dt className="text-slate-500 dark:text-[#8E8A9E]">Verified fee total</dt>
            <dd className="font-mono font-semibold tabular-nums text-[#C80858] dark:text-[#E11D6D]">
              ₹{confirmation.expected_amount_inr}
            </dd>
          </div>
          <div className="flex items-center justify-between py-3">
            <dt className="text-slate-500 dark:text-[#8E8A9E]">Registration status</dt>
            <dd className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              Confirmed
            </dd>
          </div>
          <div className="flex items-center justify-between py-3">
            <dt className="text-slate-500 dark:text-[#8E8A9E]">Credentials email</dt>
            <dd className="text-xs font-medium text-slate-700 dark:text-[#B8B4C8]">
              {(confirmation.credentials_emails_sent ?? 0) > 0 &&
              (confirmation.credentials_emails_failed ?? 0) === 0
                ? `Sent to all ${confirmation.team_size} participant(s)`
                : (confirmation.credentials_emails_sent ?? 0) > 0
                  ? `Sent to ${confirmation.credentials_emails_sent}/${confirmation.team_size} participant(s)`
                  : 'Queued / contact organizers if not received'}
            </dd>
          </div>
        </dl>

        <p className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600 dark:border-white/10 dark:bg-[#181624] dark:text-[#B8B4C8]">
          Your registration is confirmed and individual CTFd login credentials have been emailed to every team member. Please check your inbox and spam folder, and keep your password confidential.
        </p>

        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex h-10 items-center justify-center rounded-lg bg-[#C80858] px-5 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#A60648] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/40 dark:bg-[#E11D6D] dark:hover:bg-[#C80858]"
          >
            Return to homepage
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {isClosed && (
        <div className="flex items-center gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.5} />
          <span>
            {isCapacityFull
              ? 'Registration capacity of 2,000+ participants has been reached. Registration for CyRA CTF 1.0 is now closed.'
              : 'Registration for CyRA CTF 1.0 is closed'}
          </span>
        </div>
      )}

      {!isClosed && isFinalTeamGrace && stats && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.5} />
          <span>
            Final registration slot open ({stats.total_participants.toLocaleString()} /{' '}
            {stats.max_participants.toLocaleString()} participants registered): one last team (1–4
            members) may still complete registration before closing.
          </span>
        </div>
      )}

      {!isSupabaseConfigured && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
          <span>
            Supabase environment variables are not configured. You can preview all four steps, while live submission requires Supabase and Google Drive configuration on the backend.
          </span>
        </div>
      )}

      {/* Segmented 5-Step Header */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {STEPS.map((s) => {
          const active = step === s.num;
          const done = step > s.num;
          return (
            <div
              key={s.num}
              className={`rounded-xl border border-t-2 px-4 py-3 backdrop-blur-xl transition-colors duration-150 ${
                active
                  ? 'border-white/70 border-t-[#C80858] bg-white/75 shadow-md dark:border-white/15 dark:border-t-[#E11D6D] dark:bg-[#11101B]/75'
                  : done
                    ? 'border-white/50 border-t-emerald-500 bg-white/55 dark:border-white/10 dark:border-t-emerald-400 dark:bg-[#11101B]/55'
                    : 'border-white/40 border-t-transparent bg-white/45 opacity-85 dark:border-white/10 dark:border-t-transparent dark:bg-[#11101B]/45'
              }`}
            >
              <div
                className={`font-mono text-xs tabular-nums ${
                  active
                    ? 'font-medium text-[#C80858] dark:text-[#E11D6D]'
                    : done
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-600 dark:text-[#8E8A9E]'
                }`}
              >
                {s.code}
              </div>
              <div className="mt-0.5 text-sm font-medium text-slate-900 dark:text-[#F5F1FF]">
                {s.title}
              </div>
            </div>
          );
        })}
      </div>

      {/* Main Wizard Card */}
      <div className="rounded-2xl border border-white/60 bg-white/65 p-6 shadow-lg backdrop-blur-xl dark:border-white/15 dark:bg-[#11101B]/65 sm:p-8">
        {errors.length > 0 && (
          <div className="mb-6 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-700 dark:text-rose-200">
            <div className="font-medium">Fix the following before continuing</div>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs sm:text-sm">
              {errors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {/* STEP 1 — TEAM CATEGORY */}
        {step === 1 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-[#F5F1FF]">
                Team category
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-[#B8B4C8]">
                Choose Internal for Sree Sakthi Engineering College or External for other institutions
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <button
                type="button"
                aria-pressed={teamCategory === 'internal'}
                onClick={() => handleCategoryChange('internal')}
                className={`rounded-xl border p-4 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/30 ${
                  teamCategory === 'internal'
                    ? 'border-[#C80858] bg-[#C80858]/10 dark:border-[#E11D6D] dark:bg-[#E11D6D]/15'
                    : 'border-slate-200/80 bg-white/55 hover:border-slate-300 dark:border-white/10 dark:bg-[#181624]/60 dark:hover:border-white/20'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Building2
                    className={`h-4 w-4 ${
                      teamCategory === 'internal'
                        ? 'text-[#C80858] dark:text-[#E11D6D]'
                        : 'text-slate-500 dark:text-[#8E8A9E]'
                    }`}
                    strokeWidth={1.5}
                  />
                  <span className="text-sm font-medium text-slate-900 dark:text-[#F5F1FF]">
                    Internal team
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-[#B8B4C8]">
                  Participants from Sree Sakthi Engineering College (Internal classification)
                </p>
              </button>

              <button
                type="button"
                aria-pressed={teamCategory === 'external'}
                onClick={() => handleCategoryChange('external')}
                className={`rounded-xl border p-4 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/30 ${
                  teamCategory === 'external'
                    ? 'border-[#C80858] bg-[#C80858]/10 dark:border-[#E11D6D] dark:bg-[#E11D6D]/15'
                    : 'border-slate-200/80 bg-white/55 hover:border-slate-300 dark:border-white/10 dark:bg-[#181624]/60 dark:hover:border-white/20'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Users
                    className={`h-4 w-4 ${
                      teamCategory === 'external'
                        ? 'text-[#C80858] dark:text-[#E11D6D]'
                        : 'text-slate-500 dark:text-[#8E8A9E]'
                    }`}
                    strokeWidth={1.5}
                  />
                  <span className="text-sm font-medium text-slate-900 dark:text-[#F5F1FF]">
                    External team
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-[#B8B4C8]">
                  Participants from other colleges competing for the open prize pool
                </p>
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-[#B8B4C8]">
                  Team name *
                </label>
                <input
                  type="text"
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="KitsuneZero"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-[#B8B4C8]">
                  College name *
                </label>
                <input
                  type="text"
                  value={teamCategory === 'internal' ? HOST_COLLEGE_NAME : collegeName}
                  disabled={teamCategory === 'internal'}
                  onChange={(e) => setCollegeName(e.target.value)}
                  placeholder="College name"
                  className={`${INPUT_CLASS} disabled:cursor-not-allowed disabled:opacity-65`}
                />
              </div>
            </div>
          </div>
        )}

        {/* STEP 2 — TEAM SIZE */}
        {step === 2 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-[#F5F1FF]">
                Team size
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-[#B8B4C8]">
                Select 1 to 4 participants (team leader counts as 1). Fee is ₹{FEE_PER_PARTICIPANT_INR} per participant.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[1, 2, 3, 4].map((size) => {
                const fee = calculateRegistrationFee(size);
                const selected = teamSize === size;
                return (
                  <button
                    key={size}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handleTeamSizeChange(size)}
                    className={`rounded-xl border p-4 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/30 ${
                      selected
                        ? 'border-[#C80858] bg-[#C80858]/10 dark:border-[#E11D6D] dark:bg-[#E11D6D]/15'
                        : 'border-slate-200/80 bg-white/55 hover:border-slate-300 dark:border-white/10 dark:bg-[#181624]/60 dark:hover:border-white/20'
                    }`}
                  >
                    <div className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-[#F5F1FF]">
                      {size}
                    </div>
                    <div className="mt-1 text-xs text-slate-600 dark:text-[#B8B4C8]">
                      {size === 1 ? '1 member' : `${size} members`}
                    </div>
                    <div
                      className={`mt-3 font-mono text-sm font-semibold tabular-nums ${
                        selected
                          ? 'text-[#C80858] dark:text-[#E11D6D]'
                          : 'text-slate-700 dark:text-[#B8B4C8]'
                      }`}
                    >
                      ₹{fee}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm dark:border-white/10 dark:bg-[#0B0A12]">
              <span className="text-slate-600 dark:text-[#B8B4C8]">
                {teamSize} participant{teamSize === 1 ? '' : 's'} (Team leader
                {teamSize > 1 ? ` + ${teamSize - 1} member${teamSize - 1 === 1 ? '' : 's'}` : ''})
              </span>
              <span className="font-mono font-semibold tabular-nums text-[#C80858] dark:text-[#E11D6D]">
                Total ₹{calculatedTotal}
              </span>
            </div>
          </div>
        )}

        {/* STEP 3 — PARTICIPANT DETAILS */}
        {step === 3 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-[#F5F1FF]">
                Participant details
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-[#B8B4C8]">
                Each participant requires a unique CTF username, email, and a college ID image (JPG, JPEG, PNG, or WebP, max 5 MB).
              </p>
            </div>

            <div className="space-y-4">
              {participants.map((p, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200/80 bg-white/55 p-4 dark:border-white/10 dark:bg-[#181624]/60 sm:p-5"
                >
                  <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/10">
                    <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-[#F5F1FF]">
                      <UserCheck className="h-4 w-4 text-slate-500 dark:text-[#8E8A9E]" strokeWidth={1.5} />
                      {idx === 0 ? 'Participant 1 — Team leader' : `Participant ${idx + 1}`}
                    </div>
                    {idx === 0 && (
                      <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-xs text-slate-600 dark:border-white/10 dark:bg-[#0B0A12] dark:text-[#B8B4C8]">
                        Leader
                      </span>
                    )}
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-[#B8B4C8]">
                        Full name *
                      </label>
                      <input
                        type="text"
                        value={p.full_name}
                        onChange={(e) => updateParticipant(idx, { full_name: e.target.value })}
                        placeholder="Name on college ID"
                        className={INPUT_CLASS}
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-[#B8B4C8]">
                        CTF username *
                      </label>
                      <input
                        type="text"
                        value={p.ctf_username}
                        onChange={(e) => updateParticipant(idx, { ctf_username: e.target.value })}
                        placeholder="sakura_pwn01"
                        className={INPUT_CLASS}
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-[#B8B4C8]">
                        College name *
                      </label>
                      <input
                        type="text"
                        value={teamCategory === 'internal' ? HOST_COLLEGE_NAME : p.college_name}
                        disabled={teamCategory === 'internal'}
                        onChange={(e) => updateParticipant(idx, { college_name: e.target.value })}
                        placeholder="College name"
                        className={`${INPUT_CLASS} disabled:cursor-not-allowed disabled:opacity-65`}
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-[#B8B4C8]">
                        Phone number *
                      </label>
                      <input
                        type="tel"
                        value={p.phone_number}
                        onChange={(e) => updateParticipant(idx, { phone_number: e.target.value })}
                        placeholder="+91 9876543210"
                        className={INPUT_CLASS}
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-[#B8B4C8]">
                        Email address *
                      </label>
                      <input
                        type="email"
                        value={p.email}
                        onChange={(e) => updateParticipant(idx, { email: e.target.value })}
                        placeholder="name@college.edu"
                        className={INPUT_CLASS}
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-[#B8B4C8]">
                        College ID image *
                      </label>
                      <label className="mt-1.5 flex h-[42px] cursor-pointer items-center justify-between rounded-lg border border-dashed border-slate-300 bg-white px-3.5 text-xs text-slate-600 transition-colors duration-150 hover:border-[#C80858] focus-within:border-[#C80858] focus-within:ring-2 focus-within:ring-[#C80858]/25 dark:border-white/15 dark:bg-[#0B0A12] dark:text-[#B8B4C8] dark:hover:border-[#E11D6D] dark:focus-within:border-[#E11D6D] dark:focus-within:ring-[#E11D6D]/30">
                        <span className="flex items-center gap-2 truncate">
                          <ImagePlus
                            className="h-4 w-4 shrink-0 text-slate-500 dark:text-[#8E8A9E]"
                            strokeWidth={1.5}
                          />
                          <span className="truncate">
                            {p.college_id_file ? p.college_id_file.name : 'JPG, PNG or WebP (max 5 MB)'}
                          </span>
                        </span>
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                          className="sr-only"
                          onChange={(e) =>
                            updateParticipant(idx, { college_id_file: e.target.files?.[0] ?? null })
                          }
                        />
                      </label>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* STEP 4 — PAYMENT DETAILS */}
        {step === 4 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-[#F5F1FF]">
                Payment details
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-[#B8B4C8]">
                Registration fee is ₹{FEE_PER_PARTICIPANT_INR} per participant. Server-verified total for {teamSize} participant{teamSize === 1 ? '' : 's'} is{' '}
                <span className="font-mono font-semibold tabular-nums text-[#C80858] dark:text-[#E11D6D]">
                  ₹{calculatedTotal}
                </span>
                .
              </p>
            </div>

            <div className="grid gap-6 md:grid-cols-12">
              {/* Payment QR Display Area */}
              <div className="rounded-xl border border-slate-200/80 bg-white/55 p-4 dark:border-white/10 dark:bg-[#181624]/60 md:col-span-5">
                <div className="text-xs font-medium text-slate-600 dark:text-[#B8B4C8]">
                  Payment QR
                </div>
                <div className="mt-3 flex min-h-[224px] items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-[#0B0A12]">
                  {!qrImageFailed ? (
                    <img
                      src={config.payment_qr_path || '/payment_qr.jpeg'}
                      alt="CyRA CTF 1.0 Payment QR"
                      onError={() => setQrImageFailed(true)}
                      className="max-h-56 w-auto rounded object-contain"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-2 px-3 py-6 text-center">
                      <QrCode className="h-10 w-10 text-slate-400 dark:text-[#8E8A9E]" strokeWidth={1.5} />
                      <div className="text-xs font-medium text-slate-700 dark:text-[#F5F1FF]">
                        Payment QR pending upload
                      </div>
                      <p className="text-xs leading-relaxed text-slate-500 dark:text-[#8E8A9E]">
                        Expects <code className="font-mono">payment_qr.jpeg</code> in public assets
                      </p>
                    </div>
                  )}
                </div>
                <div className="mt-3 flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs dark:border-white/10 dark:bg-[#0B0A12]">
                  <span className="text-slate-500 dark:text-[#8E8A9E]">Amount payable</span>
                  <span className="font-mono text-base font-semibold tabular-nums text-[#C80858] dark:text-[#E11D6D]">
                    ₹{calculatedTotal}
                  </span>
                </div>
              </div>

              {/* Payment Fields & Summary */}
              <div className="space-y-4 md:col-span-7">
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-[#B8B4C8]">
                    Transaction ID *
                  </label>
                  <div className="relative mt-1.5">
                    <CreditCard
                      className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400 dark:text-[#8E8A9E]"
                      strokeWidth={1.5}
                    />
                    <input
                      type="text"
                      value={transactionId}
                      onChange={(e) => setTransactionId(e.target.value)}
                      placeholder="UPI or bank reference ID"
                      className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors duration-150 focus:border-[#C80858] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/25 dark:border-white/10 dark:bg-[#0B0A12] dark:text-[#F5F1FF] dark:placeholder:text-[#6E6A80] dark:focus:border-[#E11D6D] dark:focus-visible:ring-[#E11D6D]/30"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-[#B8B4C8]">
                    Transaction screenshot *
                  </label>
                  <label className="mt-1.5 flex h-[44px] cursor-pointer items-center justify-between rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-3.5 text-xs text-slate-600 transition-colors duration-150 hover:border-[#C80858] focus-within:border-[#C80858] focus-within:ring-2 focus-within:ring-[#C80858]/25 dark:border-white/15 dark:bg-[#0B0A12] dark:text-[#B8B4C8] dark:hover:border-[#E11D6D] dark:focus-within:border-[#E11D6D] dark:focus-within:ring-[#E11D6D]/30">
                    <span className="flex items-center gap-2 truncate">
                      <FileCheck2
                        className="h-4 w-4 shrink-0 text-slate-500 dark:text-[#8E8A9E]"
                        strokeWidth={1.5}
                      />
                      <span className="truncate">
                        {paymentScreenshot ? paymentScreenshot.name : 'JPG, PNG, WebP or PDF (max 3.5 MB)'}
                      </span>
                    </span>
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                      className="sr-only"
                      onChange={(e) => setPaymentScreenshot(e.target.files?.[0] ?? null)}
                    />
                  </label>
                </div>

                <div className="rounded-xl border border-slate-200/80 bg-white/55 p-4 text-xs dark:border-white/10 dark:bg-[#181624]/60">
                  <div className="font-medium text-slate-900 dark:text-[#F5F1FF]">
                    Payment checklist
                  </div>
                  <p className="mt-1.5 leading-relaxed text-slate-600 dark:text-[#B8B4C8]">
                    Enter your UPI/bank transaction ID and upload the payment receipt screenshot. Next, you will review every participant&apos;s details and email addresses before submitting.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STEP 5 — REVIEW PARTICIPANTS & EMAIL CONFIRMATION BEFORE SUBMISSION */}
        {step === 5 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-[#F5F1FF]">
                Review details &amp; confirm emails
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-[#B8B4C8]">
                Verify every participant&apos;s details carefully before submitting. Confirmation and CTFd platform credentials will be emailed immediately to these addresses.
              </p>
            </div>

            <div className="flex items-start gap-3 rounded-xl border border-[#C80858]/25 bg-[#C80858]/5 p-4 text-xs leading-relaxed text-slate-700 dark:border-[#E11D6D]/35 dark:bg-[#E11D6D]/10 dark:text-[#F5F1FF]">
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#C80858] dark:text-[#FF9FCA]" />
              <span>
                Please double-check every participant&apos;s <strong>Email address</strong> and <strong>CTF username</strong> below before submitting. Credentials cannot be delivered if an email address has a typo.
              </span>
            </div>

            {/* Team & Payment Overview */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200/80 bg-white/55 p-4 text-xs dark:border-white/10 dark:bg-[#181624]/60">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2 dark:border-white/10">
                  <span className="font-semibold text-slate-900 dark:text-[#F5F1FF]">Team details</span>
                  <button
                    type="button"
                    onClick={() => {
                      setErrors([]);
                      setStep(1);
                    }}
                    className="inline-flex items-center gap-1 font-medium text-[#C80858] hover:underline dark:text-[#FF9FCA]"
                  >
                    <Pencil className="h-3 w-3" />
                    Edit
                  </button>
                </div>
                <dl className="mt-2.5 space-y-1.5 text-slate-600 dark:text-[#B8B4C8]">
                  <div className="flex justify-between gap-2">
                    <dt>Team name</dt>
                    <dd className="font-semibold text-slate-900 dark:text-[#F5F1FF]">{teamName}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>Category</dt>
                    <dd className="font-medium text-slate-900 dark:text-[#F5F1FF]">
                      {teamCategory === 'internal' ? 'Internal team' : 'External team'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>College</dt>
                    <dd className="text-right font-medium text-slate-900 dark:text-[#F5F1FF]">
                      {teamCategory === 'internal' ? HOST_COLLEGE_NAME : collegeName}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-white/55 p-4 text-xs dark:border-white/10 dark:bg-[#181624]/60">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2 dark:border-white/10">
                  <span className="font-semibold text-slate-900 dark:text-[#F5F1FF]">Payment summary</span>
                  <button
                    type="button"
                    onClick={() => {
                      setErrors([]);
                      setStep(4);
                    }}
                    className="inline-flex items-center gap-1 font-medium text-[#C80858] hover:underline dark:text-[#FF9FCA]"
                  >
                    <Pencil className="h-3 w-3" />
                    Edit
                  </button>
                </div>
                <dl className="mt-2.5 space-y-1.5 text-slate-600 dark:text-[#B8B4C8]">
                  <div className="flex justify-between gap-2">
                    <dt>Fee total ({teamSize} × ₹250)</dt>
                    <dd className="font-mono font-semibold text-[#C80858] dark:text-[#E11D6D]">
                      ₹{calculatedTotal}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>Transaction ID</dt>
                    <dd className="font-mono font-medium text-slate-900 dark:text-[#F5F1FF]">
                      {transactionId}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>Receipt</dt>
                    <dd className="truncate font-medium text-slate-900 dark:text-[#F5F1FF]">
                      {paymentScreenshot?.name ?? 'Attached'}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>

            {/* Participant Details & Email Verification Cards */}
            <div className="rounded-xl border border-slate-200/80 bg-white/55 p-4 dark:border-white/10 dark:bg-[#181624]/60">
              <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-2 dark:border-white/10">
                <span className="text-sm font-semibold text-slate-900 dark:text-[#F5F1FF]">
                  Participants ({participants.length}) — verify emails
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setErrors([]);
                    setStep(3);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#C80858] hover:underline dark:text-[#FF9FCA]"
                >
                  <Pencil className="h-3 w-3" />
                  Edit participants
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {participants.map((p, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-slate-200 bg-white p-3.5 text-xs dark:border-white/10 dark:bg-[#0B0A12]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-[#F5F1FF]">
                        {p.full_name}
                      </span>
                      <span className="rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:border-white/10 dark:text-[#BCAEFF]">
                        {idx === 0 ? 'Captain / Leader' : `Member ${idx + 1}`}
                      </span>
                    </div>
                    <div className="mt-2 space-y-1 text-slate-600 dark:text-[#B8B4C8]">
                      <div>
                        Email (credentials sent here):{' '}
                        <strong className="break-all text-[#C80858] dark:text-[#FF9FCA]">
                          {p.email}
                        </strong>
                      </div>
                      <div>
                        CTF Username:{' '}
                        <span className="font-mono font-medium text-slate-900 dark:text-[#F5F1FF]">
                          @{p.ctf_username}
                        </span>
                      </div>
                      <div>Phone: {p.phone_number}</div>
                      <div>College: {teamCategory === 'internal' ? HOST_COLLEGE_NAME : p.college_name}</div>
                      <div className="truncate text-[11px]">
                        College ID: {p.college_id_file?.name ?? 'Attached'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 bg-white/60 p-3.5 text-xs leading-relaxed text-slate-700 dark:border-white/10 dark:bg-[#0B0A12]/60 dark:text-[#B8B4C8]">
              <input
                type="checkbox"
                checked={confirmedAccuracy}
                onChange={(e) => setConfirmedAccuracy(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#C80858]"
              />
              <span>
                I confirm that all participant details, email addresses, college IDs, and payment records are accurate. Confirmation and CTF credentials will be emailed upon registration.
              </span>
            </label>
          </div>
        )}

        {/* Navigation Controls */}
        <div className="mt-8 flex items-center justify-between border-t border-slate-200 pt-6 dark:border-white/10">
          {step > 1 ? (
            <button
              type="button"
              disabled={checking || submitting}
              onClick={() => {
                setErrors([]);
                setStep((s) => (s - 1) as 1 | 2 | 3 | 4 | 5);
              }}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition-colors duration-150 hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/30 active:scale-[0.99] disabled:opacity-50 dark:border-white/10 dark:bg-[#181624] dark:text-[#F5F1FF] dark:hover:border-white/20"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
              Back
            </button>
          ) : (
            <div />
          )}

          {step < 5 ? (
            <button
              type="button"
              disabled={checking || isClosed}
              onClick={goNext}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#C80858] px-5 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#A60648] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/40 active:scale-[0.99] disabled:opacity-50 dark:bg-[#E11D6D] dark:hover:bg-[#C80858]"
            >
              {checking ? <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} /> : null}
              {step === 4 ? 'Review details' : 'Continue'}
              <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting || isClosed}
              onClick={handleSubmit}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#C80858] px-5 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#A60648] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/40 active:scale-[0.99] disabled:opacity-50 dark:bg-[#E11D6D] dark:hover:bg-[#C80858]"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
              ) : (
                <ShieldCheck className="h-4 w-4" strokeWidth={1.5} />
              )}
              {submitting ? uploadStatusText || 'Submitting...' : 'Submit registration'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
