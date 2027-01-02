import {windowState,ist} from '../lib/schedule';
import { UsernameField } from './UsernameField';
import { TeamPdfCard } from './TeamPdfCard';
import {pdfMode} from './pdfMode';
import {PdfCheckout,ResumePdf,hasPdfSession} from './PdfCheckout';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CheckoutUnavailable } from '../pages/CheckoutPage';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Loader2,
  Phone,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  SmoothAnimatedStepper,
  SmoothInlineStatus,
  SmoothStepContent,
} from '../components/smoothui/SmoothRegistrationMotion';
import {
  calculateRegistrationFee,
  FEE_PER_PARTICIPANT_INR,
  HOST_COLLEGE_NAME,
} from '../lib/constants';
import type {
  EventConfig,
  ParticipantFormInput,
  PublicRegistrationStats,
  TeamCategory,
} from '../lib/types';
import {
  checkRegistrationAvailability,
} from '../services/registrationService';
import {
  isHostCollegeName,
  isValidIndianPhoneDigits,
  normalizeIndianPhoneDigits,
  validateParticipantsStep,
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
// Symbol keys survive object spread but never enter JSON requests.
const memberId = Symbol('participant');
type Member = ParticipantFormInput & { [memberId]: string };

const STEPS = pdfMode
  ? ([
      { num: 1, code: '01', title: 'Team details' },
      { num: 2, code: '02', title: 'Team size' },
      { num: 3, code: '03', title: 'Participant details & ID PDF' },
      { num: 4, code: '04', title: 'Checkout & payment' },
    ] as const)
  : ([
      { num: 1, code: '01', title: 'Team details' },
      { num: 2, code: '02', title: 'Team size' },
      { num: 3, code: '03', title: 'Participant information' },
      { num: 4, code: '04', title: 'Payment' },
      { num: 5, code: '05', title: 'Review & submit' },
    ] as const);

function makeEmptyParticipant(isLeader: boolean, defaultCollege: string): Member {
  return {
    [memberId]: crypto.randomUUID(),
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
  'mt-1.5 w-full rounded-xl border border-white/65 bg-white/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 backdrop-blur-md transition-colors duration-150 focus:border-[#C80858] focus:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/25 dark:border-white/15 dark:bg-[#0B0A12]/65 dark:text-[#F5F1FF] dark:placeholder:text-[#8E8A9E] dark:focus:border-[#E11D6D] dark:focus:bg-[#0B0A12]/85 dark:focus-visible:ring-[#E11D6D]/30';

export function RegistrationWizard({ config, stats }: RegistrationWizardProps) {
  const location = useLocation();
  const normalizedPath = location.pathname.replace(/\/$/, '').toLowerCase();
  const checkout = normalizedPath === '/register/checkout';
  const paymentOrSuccessRoute =
    normalizedPath === '/register/payment/waiting' ||
    normalizedPath === '/register/payment/failed' ||
    normalizedPath === '/register/payment/cancelled' ||
    normalizedPath === '/register/success';
  const navigate = useNavigate();
  const shouldReduceMotion = useReducedMotion();

  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [stepDirection, setStepDirection] = useState<number>(1);
  const [teamCategory, setTeamCategory] = useState<TeamCategory>('external');
  const [teamName, setTeamName] = useState('');
  const [collegeName, setCollegeName] = useState('');
  const [teamSize, setTeamSize] = useState<number>(2);
  const [participants, setParticipants] = useState<Member[]>([
    makeEmptyParticipant(true, ''),
    makeEmptyParticipant(false, ''),
  ]);
  const [teamPdf, setTeamPdf] = useState<File>();
  // Keep recovery mounted across stats refreshes, even after the one-time session is cleared.
  const [resumingPdf, setResumingPdf] = useState(() => pdfMode && hasPdfSession());

  const [teamNameCheck, setTeamNameCheck] = useState<FieldCheckState>(IDLE_CHECK);
  const [emailChecks, setEmailChecks] = useState<Record<number, FieldCheckState>>({});

  const [errors, setErrors] = useState<string[]>([]);
  const [checking, setChecking] = useState(false);
  const [participantOpenIndex, setParticipantOpenIndex] = useState(0);

  const teamAbortRef = useRef<AbortController | null>(null);
  const emailTimersRef = useRef<Record<number, number>>({});
  const emailAbortsRef = useRef<Record<number, AbortController>>({});

  const feePerParticipant = config.fee_per_participant_inr || FEE_PER_PARTICIPANT_INR;
  const maxTeamSize = Math.min(4, Math.max(1, config.max_team_size || 4));
  const calculatedTotal = useMemo(() => pdfMode ? teamSize*feePerParticipant : calculateRegistrationFee(teamSize), [teamSize,feePerParticipant]);

  const resuming = resumingPdf;
  const [retryChecks,setRetryChecks]=useState(0);
  const registrationStatus = !stats || !config.registration_open || config.closure_reason==='manual_closed'
    ? 'manual_closed' : stats.registration_status==='open'?windowState(config):stats.registration_status;
  const showCounts = registrationStatus !== 'manual_closed' && (stats?.show_counts ?? true);
  const isFinalTeamGrace = Boolean(stats?.final_team_grace_active);
  const isClosed = registrationStatus !== 'open';
  const closureMessage = isClosed ? 'CLOSED' : 'OPEN';

  useEffect(() => {
    const emailTimers = emailTimersRef.current;
    const emailAborts = emailAbortsRef.current;

    return () => {
      teamAbortRef.current?.abort();
      emailKeys.current=[];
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
    if (resuming) {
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
  }, [teamName, resuming,retryChecks]);

  const emailKeys=useRef<string[]>([]);
  const emailSignature=JSON.stringify(participants.map(p=>p.email.trim().toLowerCase()));

  // Debounced live email availability check per participant
  useEffect(() => {
    for(let i=participants.length;i<emailKeys.current.length;i++){
      window.clearTimeout(emailTimersRef.current[i]);
      emailAbortsRef.current[i]?.abort();
    }
    emailKeys.current.length=participants.length;
    participants.forEach((p, idx) => {
      const raw = p.email.trim();
      const lower = raw.toLowerCase();
      const hasLocalDuplicate = participants.some(
        (other, otherIdx) => otherIdx !== idx && other.email.trim().toLowerCase() === lower
      );
      const signature=JSON.stringify([lower,hasLocalDuplicate,retryChecks,resuming]);
      if(emailKeys.current[idx]===signature)return;
      emailKeys.current[idx]=signature;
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

      if (hasLocalDuplicate) {
        setEmailChecks((prev) => ({
          ...prev,
          [idx]: { status: 'error', message: 'Email already registered in your team.' },
        }));
        return;
      }

      if (resuming) {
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
  }, [emailSignature, participants.length, resuming,retryChecks]);

  const prevPathRef = useRef(location.pathname);
  useEffect(() => {
    const prev = prevPathRef.current;
    prevPathRef.current = location.pathname;
    if (
      pdfMode &&
      prev === '/register/checkout' &&
      location.pathname === '/register' &&
      step === 4
    ) {
      setStep(3);
    }
  }, [location.pathname, step]);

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
    if (teamSize !== newSize) {
      setTeamPdf(undefined);
      setParticipantOpenIndex(0);
    }
    setTeamSize(newSize);
    const defaultCollege = teamCategory === 'internal' ? HOST_COLLEGE_NAME : collegeName;
    setParticipants((prev) => {
      const next: Member[] = [];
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
    if(isClosed||checking)return;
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

      if (!resuming) {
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
      const stepErrors = validateParticipantsStep(normalizedParticipants, teamCategory,pdfMode);
      if (pdfMode && !teamPdf) stepErrors.push('Select a valid team college ID PDF.');
      if (stepErrors.length > 0) {
        setErrors(stepErrors);
        return;
      }

      if (!resuming) {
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

      if (pdfMode) {
        navigate('/register/checkout');
      }
      navigateStep(4);
      return;
    }

  };


  if (paymentOrSuccessRoute && (step !== 4 || resuming)) return <PdfCheckout />;
  if (checkout && (step !== 4 || resuming)) return <CheckoutUnavailable />;
  if (pdfMode && step === 4) {
    const available = !isClosed && config.closure_reason === 'open' && !stats?.capacity_reached &&
      teamSize >= config.min_team_size && teamSize <= maxTeamSize &&
      participants.length === teamSize && !!teamPdf && participants[0]?.is_leader &&
      validateParticipantsStep(participants, teamCategory, true).length === 0;
    return (
      <PdfCheckout
        checkout={checkout}
        available={available}
        eventName={config.event_name}
        initialFile={teamPdf}
        onStored={() => setTeamPdf(undefined)}
        feePerParticipant={feePerParticipant}
        editTeam={() => navigateStep(1)}
        back={() => navigateStep(3)}
        input={{
          teamName,
          teamCategory,
          collegeName: teamCategory === 'internal' ? HOST_COLLEGE_NAME : collegeName,
          participants,
        }}
      />
    );
  }
  if (resumingPdf) return <PdfCheckout />;
  if (!stats) return <ResumePdf onResume={() => setResumingPdf(true)} />;
  if (isClosed && pdfMode)return <><p>Registration closed.</p><ResumePdf onResume={() => setResumingPdf(true)} /></>;
  if (isClosed) {
    return (
      <div className="rounded-2xl border border-rose-500/35 bg-white/75 p-6 shadow-lg backdrop-blur-xl dark:border-rose-500/35 dark:bg-[#11101B]/80 sm:p-8">
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-300">
            <AlertTriangle className="h-6 w-6" strokeWidth={1.75} />
          </div>
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-300">
              Registration Status
            </p>
            <h2 className="mt-1 font-orbitron text-xl font-bold text-slate-900 dark:text-[#F5F1FF]">
              {closureMessage}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-[#B8B4C8]">
              {registrationStatus === 'manual_closed'
                ? 'Registration is closed. New team submissions are currently disabled.'
                : registrationStatus === 'deadline_reached'
                  ? `Registration is closed as of ${ist(config.registration_closes_at)}.`
                  : `Registration is closed (${(stats?.max_participants ?? 2000).toLocaleString()} participant limit reached).`}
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
          <div className="flex flex-wrap gap-3">
            <Link to="/rules" className="inline-flex h-10 items-center justify-center rounded-lg bg-[#C80858] px-5 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#A60648] dark:bg-[#E11D6D] dark:hover:bg-[#C80858]">View rules</Link>
            <Link to="/contact" className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 text-sm font-medium text-slate-700 transition-colors hover:border-[#C80858] hover:text-[#C80858] dark:border-white/15 dark:bg-white/5 dark:text-[#F5F1FF]">Contact organizers</Link>
            <Link to="/" className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 text-sm font-medium text-slate-700 transition-colors hover:border-[#C80858] hover:text-[#C80858] dark:border-white/15 dark:bg-white/5 dark:text-[#F5F1FF]">Return home</Link>
            {config.discord_invite_url && <a href={config.discord_invite_url} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 text-sm font-medium text-slate-700 transition-colors hover:border-[#C80858] hover:text-[#C80858] dark:border-white/15 dark:bg-white/5 dark:text-[#F5F1FF]">Join Discord</a>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {pdfMode && <ResumePdf onResume={() => setResumingPdf(true)} />}
      <div className="flex items-start gap-3 rounded-xl border border-indigo-brand/20 bg-white/55 px-4 py-3 text-sm leading-relaxed text-slate-700 backdrop-blur-md dark:border-white/10 dark:bg-[#11101B]/70 dark:text-[#D5D1E4]">
        <Users className="mt-0.5 h-4 w-4 shrink-0 text-[#C80858] dark:text-[#FF9FCA]" aria-hidden="true" />
        <p><strong>Before you begin:</strong> have your team members&apos; email addresses, {pdfMode?'a team ID PDF':'college ID images'}, and payment details ready.</p>
      </div>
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

      {(step===1?teamNameCheck.message.startsWith('Unable'):step===3&&participants.some((_,index)=>emailChecks[index]?.message.startsWith('Unable'))) &&
        <button type="button" className="rounded-lg bg-indigo-brand px-4 py-2 text-white" onClick={()=>setRetryChecks(n=>n+1)}>Retry availability checks</button>}
      {/* SmoothUI Animated 5-Step Progress Header */}
      <div>
        <SmoothAnimatedStepper steps={STEPS} currentStep={step} />
        <p className="mt-2 text-center text-sm text-slate-600 dark:text-[#B8B4C8] sm:hidden" aria-live="polite">
          Step {step} of {STEPS.length} — {STEPS[step - 1].title}
        </p>
      </div>

      {/* Main Wizard Card */}
      <div className="glass-panel-elevated rounded-2xl p-6 sm:p-8">
        <AnimatePresence>
          {errors.length > 0 && (
            <motion.div
              initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: shouldReduceMotion ? 0.01 : 0.2 }}
              role="alert"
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
                  className={`rounded-xl border p-4 text-left backdrop-blur-md transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/30 active:scale-[0.99] ${
                    teamCategory === 'internal'
                      ? 'border-[#C80858] bg-[#C80858]/10 dark:border-[#E11D6D] dark:bg-[#E11D6D]/15'
                      : 'border-white/60 bg-white/50 hover:border-slate-300 dark:border-white/12 dark:bg-[#181624]/50 dark:hover:border-white/25'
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
                  className={`rounded-xl border p-4 text-left backdrop-blur-md transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/30 active:scale-[0.99] ${
                    teamCategory === 'external'
                      ? 'border-[#C80858] bg-[#C80858]/10 dark:border-[#E11D6D] dark:bg-[#E11D6D]/15'
                      : 'border-white/60 bg-white/50 hover:border-slate-300 dark:border-white/12 dark:bg-[#181624]/50 dark:hover:border-white/25'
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
                  const fee = pdfMode?size*feePerParticipant:calculateRegistrationFee(size);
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
                  Add each participant&apos;s contact details{pdfMode?'':' and college ID'}. Fields marked * are required; usernames and email addresses are checked for availability as you type.
                </p>
              </div>

              <div className="space-y-4">
                <AnimatePresence initial={false}>
                  {participants.map((p, idx) => {
                    const phoneDigits = normalizeIndianPhoneDigits(p.phone_number);
                    const phoneHasInput = phoneDigits.length > 0;
                    const phoneValid = isValidIndianPhoneDigits(phoneDigits);
                    const eCheck = emailChecks[idx] ?? IDLE_CHECK;
                    const participantComplete = Boolean(
                      p.full_name.trim() &&
                        p.ctf_username.trim() &&
                        p.college_name.trim() &&
                        isValidIndianPhoneDigits(phoneDigits) &&
                        EMAIL_REGEX.test(p.email.trim()) &&
                        (pdfMode||p.college_id_file)
                    );

                    return (
                      <motion.div
                        key={p[memberId]}
                        initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                        transition={{ duration: shouldReduceMotion ? 0.01 : 0.2 }}
                        className="rounded-xl border border-white/60 bg-white/50 p-4 backdrop-blur-md dark:border-white/12 dark:bg-[#181624]/50 sm:p-5"
                      >
                        <button
                          type="button"
                          aria-expanded={participantOpenIndex === idx}
                          onClick={() => setParticipantOpenIndex(idx)}
                          className="mb-4 flex w-full items-center justify-between border-b border-slate-200 pb-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/30 dark:border-white/10"
                        >
                          <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-[#F5F1FF]">
                            <UserCheck className="h-4 w-4 text-slate-500 dark:text-[#8E8A9E]" strokeWidth={1.5} />
                            {idx === 0 ? 'Participant 1 — Team leader' : `Participant ${idx + 1}`}
                          </div>
                          <div className="flex items-center gap-2">
                            {idx === 0 && <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-xs text-slate-600 dark:border-white/10 dark:bg-[#0B0A12] dark:text-[#B8B4C8]">Leader</span>}
                            {participantComplete && <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Complete</span>}
                            <span className="text-xs text-slate-500 sm:hidden">{participantOpenIndex === idx ? 'Hide' : 'Edit'}</span>
                          </div>
                        </button>

                        <div className={`${participantOpenIndex === idx ? 'grid' : 'hidden'} gap-4 sm:grid sm:grid-cols-2`}>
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

                          <UsernameField
                            value={p.ctf_username}
                            enabled={!resuming}
                            duplicate={participants.some(other => other[memberId] !== p[memberId] &&
                              other.ctf_username.trim().toLowerCase() === p.ctf_username.trim().toLowerCase())}
                            onChange={(ctf_username) => updateParticipant(idx, { ctf_username })}
                            className={INPUT_CLASS}
                          />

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

                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>
              {pdfMode && (
                <TeamPdfCard
                  participants={participants.map((p) => p.full_name)}
                  size={teamSize}
                  file={teamPdf}
                  onChange={setTeamPdf}
                  disabled={checking}
                />
              )}
            </div>
          )}

        </SmoothStepContent>

        {/* Navigation Controls */}
        <div className="mt-8 flex items-center justify-between border-t border-slate-200 pt-6 dark:border-white/10">
          {step > 1 ? (
            <button
              type="button"
              disabled={checking}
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

            <button
              type="button"
              disabled={checking || isClosed || (pdfMode && step === 3 && !teamPdf)}
              onClick={goNext}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#C80858] px-5 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#A60648] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858]/40 active:scale-[0.98] disabled:opacity-50 dark:bg-[#E11D6D] dark:hover:bg-[#C80858]"
            >
              {checking ? (
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
              ) : null}
              Continue <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
            </button>
        </div>
      </div>
    </div>
  );
}
