import { FloatingLanterns } from '../components/FloatingLanterns';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { CheckoutPage, CheckoutUnavailable } from '../pages/CheckoutPage';
import { freshSchema } from './pdfMode';
import {
  createSessionToken,
  OriginalRequired,
  PaymentUnavailableError,
  postPdfAction,
  runPdfFlow,
  type FlowStage,
  type Result,
} from './pdfFlow';
import { useEffect, useRef, useState } from 'react';
import { type ReviewInput } from './PdfReview';
import { TeamPdfCard } from './TeamPdfCard';

const session = freshSchema ? 'cyra-fresh-resume' : 'cyra-pdf-resume';
const button =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#C80858] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#a60649] disabled:opacity-50';
const secondaryButton =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-pink-500/40 px-4 py-2 text-sm font-semibold transition hover:bg-pink-400/10 disabled:opacity-50';
const panel =
  'glass-panel-elevated min-w-0 space-y-5 rounded-3xl p-5 text-slate-900 dark:text-white sm:p-8';

export function hasPdfSession() {
  return !!sessionStorage.getItem(session);
}

export function ResumePdf({ onResume }: { onResume: () => void }) {
  return (
    <button className="mb-4 text-sm underline" onClick={onResume}>
      Resume a paid registration
    </button>
  );
}

function buildCredentialsText(result: Result): string {
  const lines = [
    'CyRA CTF 1.0 — REGISTRATION CREDENTIALS',
    'Keep this file private. These credentials are displayed only once.',
    '',
    `Registration Reference: ${result.reference ?? 'N/A'}`,
    `Payment Reference: ${result.paymentReference ?? 'N/A'}`,
    '',
    'TEAM CREDENTIALS',
    `Team Name: ${result.teamCredentials?.teamName ?? result.teamName ?? 'N/A'}`,
    `Team Password: ${result.teamCredentials?.password ?? 'N/A'}`,
    '',
    'PARTICIPANT CREDENTIALS',
  ];
  for (const r of result.credentials ?? []) {
    lines.push(
      `Name: ${r.name ?? r.username} | Username: ${r.username} | Password: ${r.password}`,
    );
  }
  lines.push(
    '',
    'For credential recovery, the team leader must open a Discord support ticket.',
  );
  return lines.join('\n');
}

export function SuccessCredentials({ result, onLeave }: { result: Result; onLeave?: () => void }) {
  const [visible, setVisible] = useState(true);
  const [copied, setCopied] = useState(false);
  const [teamCred, setTeamCred] = useState(result.teamCredentials);
  const [rows, setRows] = useState(result.credentials);
  const hasCredentials = Boolean(teamCred || (rows && rows.length > 0));

  useEffect(() => {
    const clear = () => {
      setTeamCred(undefined);
      setRows(undefined);
      result.teamCredentials = undefined;
      result.credentials = undefined;
    };
    window.addEventListener('pagehide', clear);
    return () => {
      window.removeEventListener('pagehide', clear);
      clear();
    };
  }, [result]);

  async function copyAll() {
    if (!hasCredentials) return;
    try {
      await navigator.clipboard.writeText(
        buildCredentialsText({ ...result, teamCredentials: teamCred, credentials: rows }),
      );
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* Clipboard access may be blocked by browser policy. */
    }
  }

  function download() {
    if (!hasCredentials) return;
    const text = buildCredentialsText({ ...result, teamCredentials: teamCred, credentials: rows });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    a.download = `CyRA-credentials-${result.reference ?? 'team'}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return (
    <div className="relative">
      <FloatingLanterns />
      <section className={panel + ' relative z-10'} aria-live="polite">
      <div className="flex items-start gap-3">
        <CheckCircle2 className="mt-1 h-7 w-7 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <div>
          <h2 role="status" className="font-orbitron text-2xl font-bold">
            Registration Completed!
          </h2>
          <p className="mt-1 text-sm text-slate-700 dark:text-[#cec8df]">
            {result.reference}
            {result.teamName ? ` · ${result.teamName}` : ''} · Payment confirmed · ₹{result.amount}
          </p>
        </div>
      </div>

      {!hasCredentials ? (
        <p className="rounded-2xl border border-amber-400/40 bg-amber-100/70 p-4 text-sm font-medium text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
          Your credentials were already issued and cannot be displayed again.
        </p>
      ) : (
        <>
          <div
            role="alert"
            className="flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-100/85 p-4 text-sm font-semibold text-amber-950 dark:bg-amber-500/15 dark:text-amber-100"
          >
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
            <p>
              Your credentials will be displayed only once. Download and securely save your
              credentials before leaving this page.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button type="button" className={secondaryButton} onClick={() => setVisible(!visible)}>
              {visible ? <EyeOff size={16} /> : <Eye size={16} />}
              {visible ? 'Hide passwords' : 'Show passwords'}
            </button>
            <button type="button" className={secondaryButton} onClick={() => void copyAll()}>
              {copied ? <Check size={16} /> : <Copy size={16} />}
              {copied ? 'Copied' : 'Copy credentials'}
            </button>
            <button type="button" className={button} onClick={download}>
              <Download size={16} />
              Download Credentials (.txt)
            </button>
          </div>

          {teamCred && (
            <div className="rounded-2xl border border-pink-500/30 bg-white/55 p-4 dark:border-pink-400/25 dark:bg-white/[0.04]">
              <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-[#ac084f] dark:text-[#ff9fca]">
                Team Credentials
              </h3>
              <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-slate-600 dark:text-[#cec8df]">Team name</dt>
                  <dd className="mt-0.5 font-semibold">{teamCred.teamName}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-600 dark:text-[#cec8df]">Team password</dt>
                  <dd className="mt-0.5 break-all font-mono font-semibold">
                    {visible ? teamCred.password : '••••••••••••••••••••'}
                  </dd>
                </div>
              </dl>
            </div>
          )}

          {rows && rows.length > 0 && (
            <div className="rounded-2xl border border-white/60 bg-white/55 p-4 dark:border-white/15 dark:bg-white/[0.04]">
              <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-[#ac084f] dark:text-[#ff9fca]">
                Participant Credentials
              </h3>
              <div className="mt-3 divide-y divide-pink-400/20">
                {rows.map((r) => (
                  <div
                    key={r.username}
                    className="grid gap-2 py-3 first:pt-0 last:pb-0 sm:grid-cols-3"
                  >
                    <div>
                      <div className="text-xs text-slate-600 dark:text-[#cec8df]">Participant name</div>
                      <div className="font-medium">{r.name ?? r.username}</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-600 dark:text-[#cec8df]">Username</div>
                      <div className="font-mono font-medium">{r.username}</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-600 dark:text-[#cec8df]">
                        Individual password
                      </div>
                      <div className="break-all font-mono font-semibold">
                        {visible ? r.password : '••••••••••••••••••••'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      <p className="text-sm text-slate-700 dark:text-[#cec8df]">
        For credential recovery, the team leader must contact organizers through the Discord
        support ticket system. Confirmation emails never include passwords.
      </p>
      <button
        type="button"
        className="underline"
        onClick={() => (onLeave ? onLeave() : location.reload())}
      >
        Leave registration
      </button>
    </section>
    </div>
  );
}

const PROGRESS_STAGES: Array<{ key: FlowStage; label: string }> = [
  { key: 'payment_verified', label: 'Payment verified' },
  { key: 'uploading', label: 'Uploading ID proof' },
  { key: 'verifying', label: 'Verifying document' },
  { key: 'generating_credentials', label: 'Generating credentials' },
  { key: 'complete', label: 'Registration completed' },
];

export function WaitingForPaymentCard({
  teamName,
  paymentReference,
  amount,
  paymentStatus,
  paymentUrl,
  popupBlocked,
  attempt,
  checking,
  onCheckStatus,
}: {
  teamName?: string;
  paymentReference?: string;
  amount?: number;
  paymentStatus?: string;
  paymentUrl?: string;
  popupBlocked?: boolean;
  attempt?: number;
  checking?: boolean;
  onCheckStatus: () => void;
}) {
  return (
    <div className="relative">
      <FloatingLanterns />
      <section className={panel + ' relative z-10'} aria-live="polite">
      <div className="flex flex-col items-center space-y-4 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-full border border-pink-400/40 bg-pink-500/10">
          <Loader2 className="h-8 w-8 animate-spin text-[#c80858] dark:text-[#ff9fca]" />
        </div>
        <h2 className="font-orbitron text-2xl font-bold">Waiting for Payment Confirmation</h2>
        <p className="max-w-xl text-sm leading-relaxed text-slate-700 dark:text-[#cec8df]">
          Complete your payment in the newly opened tab. Your registration will continue
          automatically once your payment is confirmed.
        </p>
      </div>

      <dl className="mx-auto grid max-w-2xl gap-4 rounded-2xl border border-white/60 bg-white/45 p-5 text-sm dark:border-white/15 dark:bg-white/[0.04] sm:grid-cols-2">
        <div>
          <dt className="text-xs text-slate-600 dark:text-[#cec8df]">Team name</dt>
          <dd className="mt-1 font-semibold">{teamName ?? '—'}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-600 dark:text-[#cec8df]">Transaction reference</dt>
          <dd className="mt-1 break-all font-mono font-semibold">{paymentReference ?? 'Preparing…'}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-600 dark:text-[#cec8df]">Total payable amount</dt>
          <dd className="mt-1 font-mono font-semibold">{amount !== undefined ? `₹${amount}` : '—'}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-600 dark:text-[#cec8df]">Payment status</dt>
          <dd className="mt-1 font-semibold capitalize">
            {paymentStatus === 'uncertain' ? 'Reconciling (do not pay again)' : paymentStatus ?? 'Pending'}
          </dd>
        </div>
      </dl>

      {popupBlocked && paymentUrl && (
        <div
          role="alert"
          className="mx-auto max-w-2xl rounded-2xl border border-amber-500/40 bg-amber-100/80 p-4 text-sm text-amber-950 dark:bg-amber-500/15 dark:text-amber-100"
        >
          Your browser blocked the new payment tab. Open the payment portal manually below:
          <div className="mt-2">
            <a
              href={paymentUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={button}
            >
              Open Payment Portal <ExternalLink size={15} />
            </a>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-center gap-3">
        <button type="button" className={button} disabled={checking} onClick={onCheckStatus}>
          <RefreshCw size={15} className={checking ? 'animate-spin' : ''} />
          Check Payment Status
        </button>
        {attempt ? (
          <span className="text-xs text-slate-600 dark:text-[#cec8df]">
            Retrying status check ({attempt}/3)…
          </span>
        ) : null}
      </div>
      <p className="text-center text-xs text-slate-600 dark:text-[#cec8df]">
        Keep this tab open. Do not pay again while verification is in progress.
      </p>
    </section>
    </div>
  );
}

export function AutomaticProgress({ stage, attempt }: { stage: FlowStage; attempt: number }) {
  const activeIdx = PROGRESS_STAGES.findIndex((s) => s.key === stage);
  return (
    <div className="relative">
      <FloatingLanterns />
      <section className={panel + ' relative z-10'} aria-live="polite">
      <h2 className="font-orbitron text-xl font-bold">Completing Your Registration</h2>
      <ol className="space-y-3" aria-label="Registration progress">
        {PROGRESS_STAGES.map((item, i) => {
          const done = i < activeIdx || stage === 'complete';
          const current = i === activeIdx && stage !== 'complete';
          return (
            <li
              key={item.key}
              aria-current={current ? 'step' : undefined}
              className={'flex items-center gap-3 ' + (current ? 'font-bold' : done ? 'text-emerald-700 dark:text-emerald-300' : 'opacity-65')}
            >
              <span
                aria-hidden
                className={
                  'grid size-7 shrink-0 place-items-center rounded-full border-2 ' +
                  (current
                    ? 'motion-safe:animate-spin border-pink-500 border-t-transparent'
                    : done
                      ? 'border-emerald-500 bg-emerald-500/15'
                      : 'border-slate-400/50')
                }
              >
                {done ? '✓' : current ? '' : i + 1}
              </span>
              {item.label}
            </li>
          );
        })}
      </ol>
      <p role="status" className="text-sm text-slate-700 dark:text-[#cec8df]">
        {attempt
          ? `Retrying automatically (${attempt}/3). Keep this tab open.`
          : 'Keep this tab open. Do not pay again.'}
      </p>
    </section>
    </div>
  );
}

export function PdfCheckout({
  checkout = false,
  available = false,
  eventName,
  input,
  back,
  feePerParticipant,
  editTeam,
  initialFile,
  onStored,
}: {
  checkout?: boolean;
  available?: boolean;
  eventName?: string;
  input?: ReviewInput;
  back?: () => void;
  feePerParticipant?: number;
  editTeam?: () => void;
  initialFile?: File;
  onStored?: () => void;
}) {
  const [result, setResult] = useState<Result>();
  const [file, setFile] = useState<File | undefined>(initialFile);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const normalizedPath = pathname.replace(/\/$/, '').toLowerCase();
  const onWaitingRoute = normalizedPath === '/register/payment/waiting';
  const onFailedRoute = normalizedPath === '/register/payment/failed';
  const onCancelledRoute = normalizedPath === '/register/payment/cancelled';
  const onSuccessRoute = normalizedPath === '/register/success';
  const [acceptedFee, setAcceptedFee] = useState<number>();
  const consent = acceptedFee !== undefined && acceptedFee === feePerParticipant;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [stage, setStage] = useState<FlowStage>('waiting');
  const [paymentUrl, setPaymentUrl] = useState<string>();
  const [popupBlocked, setPopupBlocked] = useState(false);
  const [key, setKey] = useState(() => sessionStorage.getItem(session) ?? '');
  const active = useRef<AbortController>();
  const [attempt, setAttempt] = useState(0);
  const state = result?.status;
  const isWaiting =
    busy && (stage === 'waiting' || state === 'pending' || state === 'uncertain');
  const isProgressing =
    busy &&
    !isWaiting &&
    ['payment_verified', 'uploading', 'verifying', 'generating_credentials', 'complete'].includes(
      stage,
    );
  const isFailed = state === 'failed' && !busy;
  const isCancelled = state === 'cancelled' && !busy;
  const missing = state === 'paid' && !file && !busy;
  const reviewing =
    input && !state && !busy && !isWaiting && !isProgressing;

  async function runFlow(opts: {
    token: string;
    initialAction: 'pay' | 'retry' | 'status';
    payment?: object;
    selected?: File;
  }) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    window.scrollTo(0, 0);
    setBusy(true);
    setAttempt(0);
    setError('');
    setNotice('');
    setPopupBlocked(false);
    try {
      setKey(opts.token);
      sessionStorage.setItem(session, opts.token);
      await runPdfFlow({
        token: opts.token,
        signal: controller.signal,
        initialAction: opts.initialAction,
        payment: opts.payment,
        file: opts.selected ?? file,
        onStage: setStage,
        retrying: setAttempt,
        onPaymentRedirect(url) {
          setPaymentUrl(url);
          navigate('/register/payment/waiting');
          const tab = window.open(url, '_blank', 'noopener,noreferrer');
          if (!tab) setPopupBlocked(true);
        },
        update(data) {
          setResult(data);
          if (data.status === 'failed') navigate('/register/payment/failed', { replace: true });
          if (data.status === 'cancelled') navigate('/register/payment/cancelled', { replace: true });
          if (data.status === 'complete') navigate('/register/success', { replace: true });
          if (['complete', 'cancelled'].includes(data.status)) {
            sessionStorage.removeItem(session);
          }
          if (['stored', 'complete'].includes(data.status)) {
            setFile(undefined);
            onStored?.();
          }
        },
      });
    } catch (e) {
      if (controller.signal.aborted) return;
      if (e instanceof PaymentUnavailableError) {
        sessionStorage.removeItem(session);
        setKey('');
        setNotice(e.message);
        return;
      }
      if (e instanceof OriginalRequired) setFile(undefined);
      setError(e instanceof TypeError ? 'Connection interrupted.' : (e as Error).message);
    } finally {
      if (active.current === controller) {
        active.current = undefined;
        setBusy(false);
      }
    }
  }

  async function startPayment() {
    if (!input || !available || !consent || !file) return;
    const token = /^[a-f0-9]{64}$/.test(key) ? key : createSessionToken();
    const payload = {
      teamName: input.teamName,
      teamCategory: input.teamCategory,
      collegeName: input.collegeName,
      acceptedTermsAndPrivacy: true,
      participants: input.participants.map((p) => ({
        full_name: p.full_name,
        ctf_username: p.ctf_username,
        college_name: p.college_name,
        phone_number: p.phone_number,
        email: p.email,
        is_leader: p.is_leader,
      })),
    };
    await runFlow({ token, initialAction: 'pay', payment: payload, selected: file });
  }

  async function checkNow() {
    if (!/^[a-f0-9]{64}$/.test(key)) {
      setError('Check your recovery code.');
      return;
    }
    await runFlow({ token: key, initialAction: 'status', selected: file });
  }

  async function retryPayment() {
    if (!/^[a-f0-9]{64}$/.test(key)) return;
    await runFlow({ token: key, initialAction: 'retry', selected: file });
  }

  async function cancelOrder() {
    if (/^[a-f0-9]{64}$/.test(key) && state) {
      try {
        await postPdfAction('cancel', {
          token: key,
          signal: AbortSignal.timeout(10000),
        });
      } catch {
        /* Clear local session only when cancelled or unpaid; server guards paid/uncertain orders. */
      }
    }
    sessionStorage.removeItem(session);
    setFile(undefined);
    navigate('/', { replace: true });
  }

  useEffect(() => {
    if (!input && hasPdfSession()) {
      void runFlow({ token: sessionStorage.getItem(session)!, initialAction: 'status' });
    }
    return () => {
      active.current?.abort();
      active.current = undefined;
    };
  }, []);

  if (state === 'complete' && result) {
    return <SuccessCredentials result={result} />;
  }

  if (onSuccessRoute && (!state || state !== 'complete')) {
    return (
      <section className={panel}>
        <h2 className="font-orbitron text-xl font-bold">Registration Confirmation Unavailable</h2>
        <p className="text-sm leading-relaxed text-slate-700 dark:text-[#cec8df]">
          This page cannot confirm payment or display credentials without an active verified
          registration in this session. Credentials are shown only once immediately after completion.
        </p>
        <Link to="/register" replace className={button}>
          Return to Registration
        </Link>
      </section>
    );
  }

  if (onCancelledRoute && !isCancelled) {
    return (
      <section className={panel}>
        <h2 className="font-orbitron text-xl font-bold">Registration Cancelled</h2>
        <p className="text-sm leading-relaxed text-slate-700 dark:text-[#cec8df]">
          No active payment session is in progress. Start a fresh registration if you wish to
          participate.
        </p>
        <Link to="/register" replace className={button}>
          Start Fresh Registration
        </Link>
      </section>
    );
  }

  if (onFailedRoute && !isFailed) {
    return (
      <section className={panel}>
        <h2 className="font-orbitron text-xl font-bold">No Failed Payment Session</h2>
        <p className="text-sm leading-relaxed text-slate-700 dark:text-[#cec8df]">
          No failed payment attempt is active in this tab. Return to registration to begin or resume
          your order.
        </p>
        <Link to="/register" replace className={button}>
          Return to Registration
        </Link>
      </section>
    );
  }

  if (onWaitingRoute && !isWaiting && !isProgressing && !state && !hasPdfSession()) {
    return (
      <section className={panel}>
        <h2 className="font-orbitron text-xl font-bold">No Active Payment Session</h2>
        <p className="text-sm leading-relaxed text-slate-700 dark:text-[#cec8df]">
          Start from registration and checkout before waiting for payment confirmation. Direct
          navigation cannot confirm payment.
        </p>
        <Link to="/register" replace className={button}>
          Return to Registration
        </Link>
      </section>
    );
  }

  if (isWaiting) {
    return (
      <WaitingForPaymentCard
        teamName={result?.teamName ?? input?.teamName}
        paymentReference={result?.paymentReference ?? result?.reference}
        amount={result?.amount ?? (feePerParticipant && input ? feePerParticipant * input.participants.length : undefined)}
        paymentStatus={result?.paymentStatus ?? state ?? 'pending'}
        paymentUrl={paymentUrl}
        popupBlocked={popupBlocked}
        attempt={attempt}
        checking={busy}
        onCheckStatus={() => {
          active.current?.abort();
          active.current = undefined;
          setBusy(false);
          void checkNow();
        }}
      />
    );
  }

  if (isProgressing) {
    return <AutomaticProgress stage={stage} attempt={attempt} />;
  }

  if (isCancelled) {
    return (
      <section className={panel}>
        <h2 className="font-orbitron text-xl font-bold">Registration Cancelled</h2>
        <p className="text-sm leading-relaxed text-slate-700 dark:text-[#cec8df]">
          This registration session has been cancelled and temporary data was cleared. Start a
          fresh registration if you wish to participate.
        </p>
        <button
          type="button"
          className={button}
          onClick={() => navigate('/register', { replace: true })}
        >
          Start Fresh Registration
        </button>
      </section>
    );
  }

  if (isFailed && result) {
    return (
      <section className={panel} role="alert">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-1 h-6 w-6 shrink-0 text-rose-600 dark:text-rose-400" />
          <div>
            <h2 className="font-orbitron text-xl font-bold">Payment Failed</h2>
            <p className="mt-1 text-sm text-slate-700 dark:text-[#cec8df]">
              {result.error ||
                'Your payment could not be completed. Your registration details remain available for retry in this session.'}
            </p>
          </div>
        </div>
        <dl className="grid gap-3 rounded-2xl border border-white/60 bg-white/45 p-4 text-sm dark:border-white/15 dark:bg-white/[0.04] sm:grid-cols-2">
          <div>
            <dt className="text-xs text-slate-600 dark:text-[#cec8df]">Team name</dt>
            <dd className="font-semibold">{result.teamName ?? input?.teamName ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-600 dark:text-[#cec8df]">Total payable</dt>
            <dd className="font-mono font-semibold">₹{result.amount}</dd>
          </div>
        </dl>
        <div className="flex flex-wrap gap-3">
          <button type="button" className={button} onClick={() => void retryPayment()}>
            Retry Payment
          </button>
          <button type="button" className={secondaryButton} onClick={() => void cancelOrder()}>
            Cancel Registration
          </button>
        </div>
      </section>
    );
  }

  if (checkout && reviewing) {
    if (!input || !eventName || !feePerParticipant) return <CheckoutUnavailable />;
    return (
      <CheckoutPage
        input={input}
        file={file}
        eventName={eventName}
        fee={feePerParticipant}
        consent={consent}
        onConsentChange={(checked) => setAcceptedFee(checked ? feePerParticipant : undefined)}
        available={available && Boolean(file)}
        busy={busy}
        notice={notice || error}
        onPayNow={() => void startPayment()}
        edit={() => {
          (back ?? editTeam)?.();
          navigate('/register', { replace: true });
        }}
        cancel={() => void cancelOrder()}
      />
    );
  }

  if (reviewing && input && eventName && feePerParticipant) {
    return (
      <CheckoutPage
        input={input}
        file={file}
        eventName={eventName}
        fee={feePerParticipant}
        consent={consent}
        onConsentChange={(checked) => setAcceptedFee(checked ? feePerParticipant : undefined)}
        available={available && Boolean(file)}
        busy={busy}
        notice={notice || error}
        onPayNow={() => void startPayment()}
        edit={() => {
          (back ?? editTeam)?.();
          navigate('/register', { replace: true });
        }}
        cancel={() => void cancelOrder()}
      />
    );
  }

  return (
    <section className={panel}>
      <h2 className="text-2xl font-bold">
        {missing ? 'Payment confirmed' : 'Resume registration'}
      </h2>
      {result?.reference && (
        <p>
          {result.reference} · ₹{result.amount} · {result.size} participant(s)
        </p>
      )}
      {missing && (
        <>
          <p>
            This tab no longer has your PDF. Select the original file to finish automatically. Your
            payment is saved.
          </p>
          <TeamPdfCard
            size={result!.size!}
            file={file}
            onChange={(next) => {
              setFile(next);
              if (next) void runFlow({ token: key, initialAction: 'status', selected: next });
            }}
          />
        </>
      )}
      {!input && !state && !busy && (
        <>
          <p>Enter the recovery code from your verified support ticket.</p>
          <input
            type="password"
            autoComplete="off"
            aria-label="Recovery code"
            className="w-full rounded-xl border border-slate-300 p-2.5 text-black"
            value={key}
            onChange={(e) => setKey(e.target.value.trim())}
          />
          <div className="flex flex-wrap gap-3">
            <button type="button" className={button} disabled={!key} onClick={() => void checkNow()}>
              {error ? 'Retry' : 'Check registration'}
            </button>
            <button type="button" className={secondaryButton} onClick={() => void cancelOrder()}>
              Forget session
            </button>
          </div>
        </>
      )}

      {error && (
        <>
          <p role="alert" className="text-rose-600 dark:text-rose-300">
            {error} Do not pay again. {!missing && 'Retry checks your existing order.'}
          </p>
          {(input || state) && !missing && (
            <button type="button" className={button} onClick={() => void checkNow()}>
              Retry
            </button>
          )}
        </>
      )}
    </section>
  );
}
