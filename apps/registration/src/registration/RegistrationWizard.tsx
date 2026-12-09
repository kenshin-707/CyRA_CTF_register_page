import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  CreditCard,
  Download,
  Loader2,
  Mail,
  Pencil,
  Phone,
  QrCode,
  RotateCcw,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { RegistrationFileUpload } from '../components/RegistrationFileUpload';
import {
  SmoothAnimatedStepper,
  SmoothInlineStatus,
  SmoothStepContent,
  SmoothSubmissionTracker,
} from '../components/smoothui/SmoothRegistrationMotion';
import { downloadRegistrationConfirmationPdf } from '../lib/confirmationPdf';
import {
  ALLOWED_ID_MIME_TYPES,
  ALLOWED_PAYMENT_MIME_TYPES,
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
import {
  isHostCollegeName,
  isValidIndianPhoneDigits,
  isValidTransactionId12,
  normalizeIndianPhoneDigits,
  validateParticipantsStep,
  validatePaymentStep,
} from './validation';

interface RegistrationWizardProps {
  config: EventConfig;
  stats?: PublicRegistrationStats | null;
}

interface FieldCheckState {
  status: 'idle' | 'checking' | 'valid' | 'error';
  message: string;
}

const IDLE_CHECK: FieldCheckState = { status: 'idle', message: '' };
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-zA-Z0-9_-]{3,32}$/;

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
  const shouldReduceMotion = useReducedMotion();

  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [stepDirection, setStepDirection] = useState<number>(1);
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
  const [acceptedTermsAndPrivacy, setAcceptedTermsAndPrivacy] = useState(false);
  const [qrImageFailed, setQrImageFailed] = useState(false);

  const [teamNameCheck, setTeamNameCheck] = useState<FieldCheckState>(IDLE_CHECK);
  const [usernameChecks, setUsernameChecks] = useState<Record<number, FieldCheckState>>({});
  const [emailChecks, setEmailChecks] = useState<Record<number, FieldCheckState>>({});

  const [errors, setErrors] = useState<string[]>([]);
  const [checking, setChecking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submissionStage, setSubmissionStage] = useState(0);
  const [uploadStatusText, setUploadStatusText] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<RegistrationConfirmation | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const teamAbortRef = useRef<AbortController | null>(null);
  const usernameTimersRef = useRef<Record<number, number>>({});
  const usernameAbortsRef = useRef<Record<number, AbortController>>({});
  const emailTimersRef = useRef<Record<number, number>>({});
  const emailAbortsRef = useRef<Record<number, AbortController>>({});

  const feePerParticipant = config.fee_per_participant_inr || FEE_PER_PARTICIPANT_INR;
  const maxTeamSize = Math.min(4, Math.max(1, config.max_team_size || 4));
  const calculatedTotal = useMemo(() => calculateRegistrationFee(teamSize), [teamSize]);

  const registrationStatus = stats
    ? stats.registration_status
    : !config.registration_open || config.closure_reason === 'manual_closed'
      ? 'manual_closed'
      : Date.now() > Date.parse(config.registration_closes_at)
        ? 'deadline_reached'
        : 'open';
  const showCounts = registrationStatus !== 'manual_closed' && (stats?.show_counts ?? true);
  const isFinalTeamGrace = Boolean(stats?.final_team_grace_active);
  const isClosed = registrationStatus !== 'open';
  const closureMessage =
    stats?.status_label ??
    (registrationStatus === 'manual_closed'
      ? 'Registration Closed'
      : registrationStatus === 'deadline_reached'
        ? 'Registration Closed – Deadline Reached'
        : registrationStatus === 'capacity_reached'
          ? 'Registration Closed – Capacity Reached'
          : 'Registration Open');

  useEffect(() => {
    const usernameTimers = usernameTimersRef.current;
    const usernameAborts = usernameAbortsRef.current;
    const emailTimers = emailTimersRef.current;
    const emailAborts = emailAbortsRef.current;

    return () => {
      teamAbortRef.current?.abort();
      Object.values(usernameTimers).forEach((t) => window.clearTimeout(t));
      Object.values(usernameAborts).forEach((c) => c.abort());
      Object.values(emailTimers).forEach((t) => window.clearTimeout(t));
      Object.values(emailAborts).forEach((c) => c.abort());
    };
  }, []);

  // Debounced live team name check
  useEffect(() => {
    const trimmed = teamName.trim();
    if (!trimmed) {
      setTeamNameCheck(IDLE_CHECK);
      return;
    }
    if (trimmed.length < 2) {
      setTeamNameCheck({ status: 'error', message: 'Team name must be at least 2 characters.' });
      return;
    }
    if (!isSupabaseConfigured) {
      setTeamNameCheck(IDLE_CHECK);
      return;
    }

    setTeamNameCheck({ status: 'checking', message: 'Checking availability...' });
    const timer = window.setTimeout(async () => {
      teamAbortRef.current?.abort();
      const controller = new AbortController();
      teamAbortRef.current = controller;
      try {
        const res = await checkRegistrationAvailability({ teamName: trimmed }, controller.signal);
        if (!controller.signal.aborted) {
          setTeamNameCheck(
            res.team_name_taken
              ? { status: 'error', message: 'Team name already registered.' }
              : { status: 'valid', message: 'Team name available.' }
          );
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setTeamNameCheck({ status: 'error', message: 'Unable to verify availability.' });
        }
      }
    }, 350);

    return () => {
      window.clearTimeout(timer);
      teamAbortRef.current?.abort();
    };
  }, [teamName]);

  const usernameSignature = participants.map((p) => p.ctf_username.trim().toLowerCase()).join('|');
  const emailSignature = participants.map((p) => p.email.trim().toLowerCase()).join('|');

  // Debounced live CTF username availability check per participant
  useEffect(() => {
    participants.forEach((p, idx) => {
      const raw = p.ctf_username.trim();
      window.clearTimeout(usernameTimersRef.current[idx]);
      usernameAbortsRef.current[idx]?.abort();

      if (!raw) {
        setUsernameChecks((prev) => ({ ...prev, [idx]: IDLE_CHECK }));
        return;
      }

      if (!USERNAME_REGEX.test(raw)) {
        setUsernameChecks((prev) => ({
          ...prev,
          [idx]: {
            status: 'error',
            message: '3–32 characters (letters, numbers, _, - only).',
          },
        }));
        return;
      }

      const lower = raw.toLowerCase();
      const hasLocalDuplicate = participants.some(
        (other, otherIdx) =>
          otherIdx !== idx && other.ctf_username.trim().toLowerCase() === lower
      );
      if (hasLocalDuplicate) {
        setUsernameChecks((prev) => ({
          ...prev,
          [idx]: { status: 'error', message: 'Username already registered in your team.' },
        }));
        return;
      }

      if (!isSupabaseConfigured) {
        setUsernameChecks((prev) => ({ ...prev, [idx]: IDLE_CHECK }));
        return;
      }

      setUsernameChecks((prev) => ({
        ...prev,
        [idx]: { status: 'checking', message: 'Checking availability...' },
      }));

      usernameTimersRef.current[idx] = window.setTimeout(async () => {
        const controller = new AbortController();
        usernameAbortsRef.current[idx] = controller;
        try {
          const avail = await checkRegistrationAvailability(
            { usernames: [raw] },
            controller.signal
          );
          if (controller.signal.aborted) return;
          const isTaken = avail.taken_usernames.some((u) => u.toLowerCase() === lower);
          setUsernameChecks((prev) => ({
            ...prev,
            [idx]: isTaken
              ? { status: 'error', message: 'Username already registered.' }
              : { status: 'valid', message: 'Username available.' },
          }));
        } catch (err) {
          if ((err as Error).name !== 'AbortError') {
            setUsernameChecks((prev) => ({
              ...prev,
              [idx]: { status: 'error', message: 'Unable to verify availability.' },
            }));
          }
        }
      }, 350);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usernameSignature, participants.length]);

  // Debounced live email availability check per participant
  useEffect(() => {
    participants.forEach((p, idx) => {
      const raw = p.email.trim();
      window.clearTimeout(emailTimersRef.current[idx]);
      emailAbortsRef.current[idx]?.abort();

      if (!raw) {
        setEmailChecks((prev) => ({ ...prev, [idx]: IDLE_CHECK }));
        return;
      }

      if (!EMAIL_REGEX.test(raw)) {
        setEmailChecks((prev) => ({
          ...prev,
          [idx]: { status: 'error', message: 'Invalid email format.' },
        }));
        return;
      }

      const lower = raw.toLowerCase();
      const hasLocalDuplicate = participants.some(
        (other, otherIdx) => otherIdx !== idx && other.email.trim().toLowerCase() === lower
      );
      if (hasLocalDuplicate) {
        setEmailChecks((prev) => ({
          ...prev,
          [idx]: { status: 'error', message: 'Email already registered in your team.' },
        }));
        return;
      }

      if (!isSupabaseConfigured) {
        setEmailChecks((prev) => ({ ...prev, [idx]: IDLE_CHECK }));
        return;
      }

      setEmailChecks((prev) => ({
        ...prev,
        [idx]: { status: 'checking', message: 'Checking availability...' },
      }));

      emailTimersRef.current[idx] = window.setTimeout(async () => {
        const controller = new AbortController();
        emailAbortsRef.current[idx] = controller;
        try {
          const avail = await checkRegistrationAvailability(
            { emails: [raw] },
            controller.signal
          );
          if (controller.signal.aborted) return;
          const isTaken = avail.taken_emails.some((e) => e.toLowerCase() === lower);
          setEmailChecks((prev) => ({
            ...prev,
            [idx]: isTaken
              ? { status: 'error', message: 'Email already registered.' }
              : { status: 'valid', message: 'Email available.' },
          }));
        } catch (err) {
          if ((err as Error).name !== 'AbortError') {
            setEmailChecks((prev) => ({
              ...prev,
              [idx]: { status: 'error', message: 'Unable to verify availability.' },
            }));
          }
        }
      }, 350);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emailSignature, participants.length]);

  const navigateStep = (next: 1 | 2 | 3 | 4 | 5) => {
    setStepDirection(next >= step ? 1 : -1);
    setStep(next);
  };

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
            : isHostCollegeName(p.college_name)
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
      if (teamCategory === 'external' && isHostCollegeName(effectiveCollege)) {
        stepErrors.push(
          `External teams cannot register using "${HOST_COLLEGE_NAME}". Select Internal team or choose your external college.`
        );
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
            setTeamNameCheck({ status: 'error', message: 'Team name already registered.' });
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
      navigateStep(2);
      return;
    }

    if (step === 2) {
      navigateStep(3);
      return;
    }

    if (step === 3) {
      const normalizedParticipants = participants.map((p) => ({
        ...p,
        college_name: teamCategory === 'internal' ? HOST_COLLEGE_NAME : p.college_name,
      }));
      const stepErrors = validateParticipantsStep(normalizedParticipants, teamCategory);
      if (stepErrors.length > 0) {
        setErrors(stepErrors);
        return;
      }

      if (isSupabaseConfigured) {
        setChecking(true);
        try {
          const avail = await checkRegistrationAvailability({
            usernames: normalizedParticipants.map((p) => p.ctf_username.trim()),
            emails: normalizedParticipants.map((p) => p.email.trim()),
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

      navigateStep(4);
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

      navigateStep(5);
    }
  };

  const handleSubmit = async () => {
    if (submitting) return;
    setErrors([]);

    const stepErrors = validatePaymentStep(transactionId, paymentScreenshot, acceptedTermsAndPrivacy);
    const participantErrors = validateParticipantsStep(participants, teamCategory);
    const allErrors = [...participantErrors, ...stepErrors];
    if (allErrors.length > 0) {
      setErrors(allErrors);
      return;
    }

    if (!isSupabaseConfigured) {
      setErrors(['Registration submission requires live backend configuration.']);
      return;
    }

    setSubmitting(true);
    setSubmissionStage(0);
    setUploadStatusText('Preparing your team for deployment...');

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
        conflictErrors.push(`Username(s) already registered: ${avail.taken_usernames.join(', ')}`);
      }
      if (avail.taken_emails.length > 0) {
        conflictErrors.push(`Email(s) already registered: ${avail.taken_emails.join(', ')}`);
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
        acceptedTermsAndPrivacy,
        onProgress: (stageIndex, msg) => {
          setSubmissionStage(stageIndex);
          setUploadStatusText(msg);
        },
      });

      setConfirmation(result);
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Registration submission failed']);
    } finally {
      setSubmitting(false);
      setUploadStatusText(null);
    }
  };

  const handleDownloadPdf = async () => {
    if (!confirmation || downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      await downloadRegistrationConfirmationPdf({
        confirmation,
        fallbackCollegeName: teamCategory === 'internal' ? HOST_COLLEGE_NAME : collegeName,
        fallbackParticipants: participants,
        contactEmail: config.contact_email,
      });
    } finally {
      setDownloadingPdf(false);
    }
  };

  if (confirmation) {
    const ackSent = Boolean(confirmation.acknowledgement_sent);

    return (
      <motion.div
        initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: shouldReduceMotion ? 0.01 : 0.28 }}
        className="rounded-2xl border border-white/60 bg-white/70 p-6 shadow-lg backdrop-blur-xl dark:border-white/15 dark:bg-[#11101B]/70 sm:p-8"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-6 dark:border-white/10">
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-6 w-6" strokeWidth={1.75} />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-300">
                Registration received · Pending payment verification
              </p>
              <h2 className="mt-1 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-[#F5F1FF]">
                {confirmation.registration_reference}
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-[#B8B4C8]">
                Keep this reference code for payment follow-up, event check-in, and organizer support
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={downloadingPdf}
            onClick={() => void handleDownloadPdf()}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-indigo-brand px-4 text-xs font-orbitron font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-[#C80858] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/50 active:scale-[0.98] disabled:opacity-50 dark:hover:bg-[#E11D6D]"
          >
            {downloadingPdf ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            Download Confirmation
          </button>
        </div>

        <dl className="mt-6 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-slate-50/75 px-4 text-sm dark:divide-white/10 dark:border-white/10 dark:bg-[#0B0A12]">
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
            <dt className="text-slate-500 dark:text-[#8E8A9E]">Registration status</dt>
            <dd className="rounded-md border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 font-mono text-xs font-semibold text-amber-700 dark:text-amber-300">
              {confirmation.registration_status === 'approved' ? 'Approved' : 'Pending Review'}
            </dd>
          </div>
          <div className="flex items-center justify-between py-3">
            <dt className="text-slate-500 dark:text-[#8E8A9E]">Payment status</dt>
            <dd className="rounded-md border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 font-mono text-xs font-semibold text-amber-700 dark:text-amber-300">
              {confirmation.payment_status === 'approved' ? 'Verified' : 'Pending Verification'}
            </dd>
          </div>
          <div className="flex items-center justify-between py-3">
            <dt className="text-slate-500 dark:text-[#8E8A9E]">Leader confirmation email</dt>
            <dd className="text-xs font-medium text-slate-700 dark:text-[#B8B4C8]">
              {ackSent
                ? `Sent to team leader (${confirmation.leader_email})`
                : `Queued for team leader (${confirmation.leader_email})`}
            </dd>
          </div>
        </dl>

        <p className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600 dark:border-white/10 dark:bg-[#181624] dark:text-[#B8B4C8]">
          Your team&apos;s registration details and payment proof have been recorded and are awaiting finance verification. No CTF credentials have been released yet — once payment is confirmed by the organizing team, all member credentials will be emailed exclusively to the team leader (<strong>{confirmation.leader_email}</strong>).
        </p>

        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            to="/"
            className="inline-flex h-10 items-center justify-center rounded-lg bg-[#C80858] px-5 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#A60648] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/40 dark:bg-[#E11D6D] dark:hover:bg-[#C80858]"
          >
            Return to homepage
          </Link>
          <button
            type="button"
            disabled={downloadingPdf}
            onClick={() => void handleDownloadPdf()}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition hover:border-[#C80858] hover:text-[#C80858] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/30 dark:border-white/15 dark:bg-[#181624] dark:text-[#F5F1FF] dark:hover:border-[#FF9FCA]"
          >
            <Download className="h-4 w-4" />
            Save PDF Copy
          </button>
        </div>
      </motion.div>
    );
  }

  if (isClosed) {
    return (
      <div className="rounded-2xl border border-rose-500/35 bg-white/75 p-6 shadow-lg backdrop-blur-xl dark:border-rose-500/35 dark:bg-[#11101B]/80 sm:p-8">
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-300">
            <AlertTriangle className="h-6 w-6" strokeWidth={1.75} />
          </div>
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-300">
              Portal Locked
            </p>
            <h2 className="mt-1 font-orbitron text-xl font-bold text-slate-900 dark:text-[#F5F1FF]">
              {closureMessage}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-[#B8B4C8]">
              {registrationStatus === 'manual_closed'
                ? 'Registration Closed. New team submissions are currently disabled by event administrators.'
                : registrationStatus === 'deadline_reached'
                  ? `The registration window closed on ${new Date(config.registration_closes_at).toLocaleString()}.`
                  : `Maximum participant capacity (${(stats?.max_participants ?? 2000).toLocaleString()}) has been reached.`}
            </p>
          </div>
        </div>

        {showCounts && stats && stats.total_teams !== null && stats.total_participants !== null && (
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 dark:border-white/10 dark:bg-[#0B0A12]">
              <div className="font-mono text-[11px] text-slate-500 dark:text-[#8E8A9E]">
                TEAMS REGISTERED
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-slate-900 dark:text-[#F5F1FF]">
                {stats.total_teams.toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 dark:border-white/10 dark:bg-[#0B0A12]">
              <div className="font-mono text-[11px] text-slate-500 dark:text-[#8E8A9E]">
                PARTICIPANTS
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-slate-900 dark:text-[#F5F1FF]">
                {stats.total_participants.toLocaleString()} / {stats.max_participants.toLocaleString()}
              </div>
            </div>
          </div>
        )}

        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex h-10 items-center justify-center rounded-lg bg-[#C80858] px-5 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#A60648] dark:bg-[#E11D6D] dark:hover:bg-[#C80858]"
          >
            Return to homepage
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {!isClosed && isFinalTeamGrace && stats && stats.total_participants !== null && (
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
            Preview mode active: live registration submission requires backend environment configuration.
          </span>
        </div>
      )}

      {/* SmoothUI Animated 5-Step Progress Header */}
      <SmoothAnimatedStepper steps={STEPS} currentStep={step} />

      {/* Main Wizard Card */}
      <div className="rounded-2xl border border-white/60 bg-white/65 p-6 shadow-lg backdrop-blur-xl dark:border-white/15 dark:bg-[#11101B]/65 sm:p-8">
        <AnimatePresence>
          {errors.length > 0 && (
            <motion.div
              initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: shouldReduceMotion ? 0.01 : 0.2 }}
              className="mb-6 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-700 dark:text-rose-200"
            >
              <div className="font-medium">Fix the following before continuing</div>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs sm:text-sm">
                {errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </motion.div>
          )}
        </AnimatePresence>

        <SmoothStepContent stepKey={step} direction={stepDirection}>
          {/* STEP 1 — TEAM CATEGORY */}
          {step === 1 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-[#F5F1FF]">
                  Team category
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-[#B8B4C8]">
                  Choose Internal for {HOST_COLLEGE_NAME} or External for other institutions across India
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <button
                  type="button"
                  aria-pressed={teamCategory === 'internal'}
                  onClick={() => handleCategoryChange('internal')}
                  className={`rounded-xl border p-4 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/30 active:scale-[0.99] ${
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
                    Participants from {HOST_COLLEGE_NAME} (Internal classification)
                  </p>
                </button>

                <button
                  type="button"
                  aria-pressed={teamCategory === 'external'}
                  onClick={() => handleCategoryChange('external')}
                  className={`rounded-xl border p-4 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/30 active:scale-[0.99] ${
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
                  <SmoothInlineStatus
                    status={teamNameCheck.status}
                    message={teamNameCheck.message}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-[#B8B4C8]">
                    Primary college name *
                  </label>
                  <input
                    type="text"
                    value={teamCategory === 'internal' ? HOST_COLLEGE_NAME : collegeName}
                    readOnly={teamCategory === 'internal'}
                    aria-readonly={teamCategory === 'internal'}
                    onChange={(e) => {
                      if (teamCategory === 'internal') return;
                      setCollegeName(e.target.value);
                    }}
                    placeholder={
                      teamCategory === 'internal'
                        ? HOST_COLLEGE_NAME
                        : 'Enter your college or university name'
                    }
                    className={`${INPUT_CLASS}${
                      teamCategory === 'internal'
                        ? ' cursor-not-allowed bg-slate-100/80 text-slate-600 dark:bg-white/[0.04] dark:text-[#B8B4C8]'
                        : ''
                    }`}
                  />
                  {teamCategory === 'external' && isHostCollegeName(collegeName) ? (
                    <SmoothInlineStatus
                      status="error"
                      message={`External teams cannot register using "${HOST_COLLEGE_NAME}". Select Internal team or enter your external institution.`}
                    />
                  ) : teamCategory === 'internal' ? (
                    <p className="mt-1.5 text-xs text-slate-500 dark:text-[#8E8A9E]">
                      Fixed to {HOST_COLLEGE_NAME} for internal teams (non-editable).
                    </p>
                  ) : null}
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
                  Select 1 to {maxTeamSize} participants (team leader counts as 1). Fee is ₹{feePerParticipant} per participant.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {[1, 2, 3, 4].filter((n) => n <= maxTeamSize).map((size) => {
                  const fee = calculateRegistrationFee(size);
                  const selected = teamSize === size;
                  return (
                    <button
                      key={size}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => handleTeamSizeChange(size)}
                      className={`rounded-xl border p-4 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/30 active:scale-[0.98] ${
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
                  Each participant requires a globally unique CTF username, valid email, 10-digit Indian mobile number (+91), and college ID image (JPG, JPEG, PNG, or WebP, max 2 MB).
                </p>
              </div>

              <div className="space-y-4">
                <AnimatePresence initial={false}>
                  {participants.map((p, idx) => {
                    const phoneDigits = normalizeIndianPhoneDigits(p.phone_number);
                    const phoneHasInput = phoneDigits.length > 0;
                    const phoneValid = isValidIndianPhoneDigits(phoneDigits);
                    const uCheck = usernameChecks[idx] ?? IDLE_CHECK;
                    const eCheck = emailChecks[idx] ?? IDLE_CHECK;

                    return (
                      <motion.div
                        key={`participant-${idx}`}
                        initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                        transition={{ duration: shouldReduceMotion ? 0.01 : 0.2 }}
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
                            <SmoothInlineStatus status={uCheck.status} message={uCheck.message} />
                          </div>

                          <div>
                            <label className="block text-sm font-medium text-slate-700 dark:text-[#B8B4C8]">
                              College name *
                            </label>
                            <input
                              type="text"
                              value={teamCategory === 'internal' ? HOST_COLLEGE_NAME : p.college_name}
                              readOnly={teamCategory === 'internal'}
                              aria-readonly={teamCategory === 'internal'}
                              onChange={(e) => {
                                if (teamCategory === 'internal') return;
                                updateParticipant(idx, { college_name: e.target.value });
                              }}
                              placeholder={
                                teamCategory === 'internal'
                                  ? HOST_COLLEGE_NAME
                                  : 'Enter college or university name'
                              }
                              className={`${INPUT_CLASS}${
                                teamCategory === 'internal'
                                  ? ' cursor-not-allowed bg-slate-100/80 text-slate-600 dark:bg-white/[0.04] dark:text-[#B8B4C8]'
                                  : ''
                              }`}
                            />
                            {teamCategory === 'external' && isHostCollegeName(p.college_name) ? (
                              <SmoothInlineStatus
                                status="error"
                                message={`External teams cannot register using "${HOST_COLLEGE_NAME}". Select Internal team or enter your external institution.`}
                              />
                            ) : null}
                          </div>

                          <div>
                            <label className="block text-sm font-medium text-slate-700 dark:text-[#B8B4C8]">
                              Phone number *
                            </label>
                            <div className="mt-1.5 flex items-center overflow-hidden rounded-lg border border-slate-300/80 bg-white/85 transition-colors duration-150 focus-within:border-[#C80858] focus-within:ring-2 focus-within:ring-[#C80858]/25 dark:border-white/15 dark:bg-[#0B0A12]/80 dark:focus-within:border-[#E11D6D] dark:focus-within:ring-[#E11D6D]/30">
                              <span className="inline-flex items-center gap-1 border-r border-slate-200 bg-slate-100/90 px-3 py-2.5 font-mono text-xs font-semibold text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-[#BCAEFF]">
                                <Phone className="h-3.5 w-3.5 text-[#C80858] dark:text-[#FF9FCA]" />
                                +91
                              </span>
                              <input
                                type="tel"
                                inputMode="numeric"
                                maxLength={10}
                                value={phoneDigits}
                                onChange={(e) => {
                                  const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 10);
                                  updateParticipant(idx, { phone_number: digitsOnly });
                                }}
                                placeholder="9876543210"
                                className="w-full bg-transparent px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-none dark:text-[#F5F1FF] dark:placeholder:text-[#6E6A80]"
                              />
                            </div>
                            {phoneHasInput && (
                              <SmoothInlineStatus
                                status={phoneValid ? 'valid' : 'error'}
                                message={
                                  phoneValid
                                    ? 'Valid 10-digit Indian mobile number (+91).'
                                    : 'Enter exactly 10 numeric digits (no letters, spaces, or symbols).'
                                }
                              />
                            )}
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
                            <SmoothInlineStatus status={eCheck.status} message={eCheck.message} />
                          </div>

                          <div>
                            <RegistrationFileUpload
                              label="College ID image *"
                              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                              allowedMimeTypes={[...ALLOWED_ID_MIME_TYPES]}
                              emptyHint="JPG, JPEG, PNG or WebP (max 2 MB)"
                              file={p.college_id_file}
                              onChange={(file) =>
                                updateParticipant(idx, { college_id_file: file })
                              }
                            />
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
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
                  Registration fee is ₹{feePerParticipant} per participant. Server-verified total for {teamSize} participant{teamSize === 1 ? '' : 's'} is{' '}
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
                      Transaction ID (12-digit numeric UTR) *
                    </label>
                    <div className="relative mt-1.5">
                      <CreditCard
                        className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400 dark:text-[#8E8A9E]"
                        strokeWidth={1.5}
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={12}
                        value={transactionId}
                        onChange={(e) => {
                          const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 12);
                          setTransactionId(digitsOnly);
                        }}
                        placeholder="123456789012"
                        className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-10 pr-3.5 font-mono text-sm text-slate-900 placeholder:text-slate-400 transition-colors duration-150 focus:border-[#C80858] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/25 dark:border-white/10 dark:bg-[#0B0A12] dark:text-[#F5F1FF] dark:placeholder:text-[#6E6A80] dark:focus:border-[#E11D6D] dark:focus-visible:ring-[#E11D6D]/30"
                      />
                    </div>
                    {transactionId.length > 0 && (
                      <SmoothInlineStatus
                        status={isValidTransactionId12(transactionId) ? 'valid' : 'error'}
                        message={
                          isValidTransactionId12(transactionId)
                            ? '12-digit Transaction ID format valid.'
                            : `Enter exactly 12 numeric digits (${transactionId.length}/12 entered).`
                        }
                      />
                    )}
                  </div>

                  <RegistrationFileUpload
                    label="Transaction screenshot *"
                    accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                    allowedMimeTypes={[...ALLOWED_PAYMENT_MIME_TYPES]}
                    emptyHint="JPG, JPEG, PNG, WebP or PDF (max 2 MB)"
                    file={paymentScreenshot}
                    onChange={(file) => setPaymentScreenshot(file)}
                    isPdfAllowed
                  />

                  <div className="rounded-xl border border-slate-200/80 bg-white/55 p-4 text-xs dark:border-white/10 dark:bg-[#181624]/60">
                    <div className="font-medium text-slate-900 dark:text-[#F5F1FF]">
                      Payment checklist
                    </div>
                    <p className="mt-1.5 leading-relaxed text-slate-600 dark:text-[#B8B4C8]">
                      Enter your 12-digit UPI transaction reference number and upload the payment receipt (max 2 MB). Next, review all participant details and accept the Terms &amp; Privacy Policy before submitting.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 5 — REVIEW PARTICIPANTS, EMAIL CONFIRMATION & TERMS ACCEPTANCE */}
          {step === 5 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-[#F5F1FF]">
                  Review details &amp; confirm submission
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-[#B8B4C8]">
                  Verify every participant&apos;s details carefully before submitting. Confirmation and CTFd platform credentials will be emailed to these addresses.
                </p>
              </div>

              <div className="flex items-start gap-3 rounded-xl border border-[#C80858]/25 bg-[#C80858]/5 p-4 text-xs leading-relaxed text-slate-700 dark:border-[#E11D6D]/35 dark:bg-[#E11D6D]/10 dark:text-[#F5F1FF]">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#C80858] dark:text-[#FF9FCA]" />
                <span>
                  Double-check every participant&apos;s <strong>Email address</strong> and <strong>CTF username</strong> below before submitting.
                </span>
              </div>

              {submitting ? (
                <SmoothSubmissionTracker
                  activeStage={submissionStage}
                  detailText={uploadStatusText}
                />
              ) : (
                <>
                  {/* Team & Payment Overview */}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="rounded-xl border border-slate-200/80 bg-white/55 p-4 text-xs dark:border-white/10 dark:bg-[#181624]/60">
                      <div className="flex items-center justify-between border-b border-slate-200 pb-2 dark:border-white/10">
                        <span className="font-semibold text-slate-900 dark:text-[#F5F1FF]">Team details</span>
                        <button
                          type="button"
                          onClick={() => {
                            setErrors([]);
                            navigateStep(1);
                          }}
                          className="inline-flex items-center gap-1 font-medium text-[#C80858] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/40 dark:text-[#FF9FCA]"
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
                            navigateStep(4);
                          }}
                          className="inline-flex items-center gap-1 font-medium text-[#C80858] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/40 dark:text-[#FF9FCA]"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit
                        </button>
                      </div>
                      <dl className="mt-2.5 space-y-1.5 text-slate-600 dark:text-[#B8B4C8]">
                        <div className="flex justify-between gap-2">
                          <dt>Fee total ({teamSize} × ₹{feePerParticipant})</dt>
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

                  {/* Participant Details Verification Cards */}
                  <div className="rounded-xl border border-slate-200/80 bg-white/55 p-4 dark:border-white/10 dark:bg-[#181624]/60">
                    <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-2 dark:border-white/10">
                      <span className="text-sm font-semibold text-slate-900 dark:text-[#F5F1FF]">
                        Participants ({participants.length}) — verify emails
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setErrors([]);
                          navigateStep(3);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#C80858] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/40 dark:text-[#FF9FCA]"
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
                              Email:{' '}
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
                            <div>Phone: +91 {normalizeIndianPhoneDigits(p.phone_number)}</div>
                            <div>College: {teamCategory === 'internal' ? HOST_COLLEGE_NAME : p.college_name}</div>
                            <div className="truncate text-[11px]">
                              College ID: {p.college_id_file?.name ?? 'Attached'}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Privacy Policy & Terms Acceptance */}
                  <div className="rounded-xl border border-slate-200 bg-white/70 p-4 text-xs leading-relaxed text-slate-700 dark:border-white/10 dark:bg-[#0B0A12]/70 dark:text-[#B8B4C8]">
                    <div className="mb-2.5 flex flex-wrap items-center gap-3 text-xs font-semibold">
                      <a
                        href="/terms"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#C80858] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/40 dark:text-[#FF9FCA]"
                      >
                        Read Terms &amp; Conditions ↗
                      </a>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <a
                        href="/privacy"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#C80858] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/40 dark:text-[#FF9FCA]"
                      >
                        Read Privacy Policy ↗
                      </a>
                      <span className="text-[11px] font-normal text-slate-500 dark:text-[#8E8A9E]">
                        (Opens in a new tab without losing your form details)
                      </span>
                    </div>

                    <label className="flex cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        checked={acceptedTermsAndPrivacy}
                        onChange={(e) => setAcceptedTermsAndPrivacy(e.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-[#C80858]"
                      />
                      <span>
                        I accept the{' '}
                        <a
                          href="/terms"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-[#C80858] underline dark:text-[#FF9FCA]"
                        >
                          Terms &amp; Conditions
                        </a>{' '}
                        and{' '}
                        <a
                          href="/privacy"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-[#C80858] underline dark:text-[#FF9FCA]"
                        >
                          Privacy Policy
                        </a>
                        , and confirm that all participant details, email addresses, college IDs, and payment records are accurate.
                      </span>
                    </label>
                  </div>
                </>
              )}
            </div>
          )}
        </SmoothStepContent>

        {/* Navigation Controls */}
        <div className="mt-8 flex items-center justify-between border-t border-slate-200 pt-6 dark:border-white/10">
          {step > 1 ? (
            <button
              type="button"
              disabled={checking || submitting}
              onClick={() => {
                setErrors([]);
                navigateStep((step - 1) as 1 | 2 | 3 | 4 | 5);
              }}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition-colors duration-150 hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/30 active:scale-[0.98] disabled:opacity-50 dark:border-white/10 dark:bg-[#181624] dark:text-[#F5F1FF] dark:hover:border-white/20"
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
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#C80858] px-5 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#A60648] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/40 active:scale-[0.98] disabled:opacity-50 dark:bg-[#E11D6D] dark:hover:bg-[#C80858]"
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
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#C80858] px-5 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#A60648] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/40 active:scale-[0.98] disabled:opacity-50 dark:bg-[#E11D6D] dark:hover:bg-[#C80858]"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                  Processing...
                </>
              ) : errors.length > 0 ? (
                <>
                  <RotateCcw className="h-4 w-4" strokeWidth={1.5} />
                  Retry submission
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" strokeWidth={1.5} />
                  Submit registration
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
