import { useNavigate } from 'react-router-dom';
import { CheckoutPage, CheckoutUnavailable } from '../pages/CheckoutPage';
import { freshSchema } from './pdfMode';
import { OriginalRequired, runPdfFlow, type Result } from './pdfFlow';
import { useEffect, useRef, useState } from 'react';
import { PdfReview, type ReviewInput } from './PdfReview';
import { TeamPdfCard } from './TeamPdfCard';

const session = freshSchema ? 'cyra-fresh-resume' : 'cyra-pdf-resume';
const button =
  'rounded-lg bg-[#C80858] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
const panel =
  'glass-panel-elevated min-w-0 space-y-5 rounded-2xl p-3 text-slate-900 dark:text-white sm:p-8';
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
function Success({ result }: { result: Result }) {
  const [visible, show] = useState(true);
  const [rows, setRows] = useState(result.credentials);
  useEffect(() => {
    const clear = () => {
      setRows(undefined);
      result.credentials = undefined;
    };
    window.addEventListener('pagehide', clear);
    return () => window.removeEventListener('pagehide', clear);
  }, [result]);
  function download() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob(
        [result.reference + '\n' + rows!.map((r) => r.username + '\t' + r.password).join('\n')],
        {
          type: 'text/plain',
        },
      ),
    );
    a.download = 'CyRA-credentials.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <section className={panel}>
      <h2 role="status" className="text-xl font-bold">
        Registration successful! · {result.reference}
      </h2>
      <p>Payment confirmed · ₹{result.amount}</p>
      {!rows && <p>Your credentials were already issued. They cannot be displayed again.</p>}
      {rows && (
        <>
          <p role="alert" className="rounded-xl bg-amber-100 p-4 font-bold text-amber-950">
            Download your credentials before leaving. This is your only chance to save them here.
            Keep the file private.
          </p>
          <button className={button} onClick={() => show(!visible)}>
            {visible ? 'Hide' : 'Show'} credentials
          </button>{' '}
          <button className={button} onClick={download}>
            Download Credentials (.txt)
          </button>
          {visible &&
            rows.map((r) => (
              <pre key={r.username} className="whitespace-pre-wrap break-all">
                {r.username} · {r.password}
              </pre>
            ))}
        </>
      )}
      <p>
        For recovery, the team leader must open a Discord support ticket and verify the team’s
        identity with an organizer.
      </p>
      <button className="underline" onClick={() => location.reload()}>
        Leave registration
      </button>
    </section>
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
  const [acceptedFee, setAcceptedFee] = useState<number>();
  const consent = acceptedFee !== undefined && acceptedFee === feePerParticipant;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [key, setKey] = useState(() => sessionStorage.getItem(session) ?? '');
  const active = useRef<AbortController>();
  const [attempt, setAttempt] = useState(0);
  const state = result?.status;
  const retry = state === 'failed' || state === 'cancelled';
  const reviewing = input && (!state || retry) && !busy && !error;
  const missing = state === 'paid' && !file && !busy;
  async function start(selected = file) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    window.scrollTo(0, 0);
    setBusy(true);
    setAttempt(0);
    setError('');
    try {
      // Paid recovery only. Never create a payment session from checkout.
      const token = key;
      if (!/^[a-f0-9]{64}$/.test(token)) throw Error('Check your recovery code.');
      setKey(token);
      sessionStorage.setItem(session, token);
      await runPdfFlow({
        token,
        signal: controller.signal,
        file: selected,
        retrying: setAttempt,
        update(data) {
          setResult(data);
          if (['complete', 'failed', 'cancelled'].includes(data.status))
            sessionStorage.removeItem(session);
          if (['stored', 'complete'].includes(data.status)) {
            setFile(undefined);
            onStored?.();
          }
        },
      });
    } catch (e) {
      if (controller.signal.aborted) return;
      if (e instanceof OriginalRequired) setFile(undefined);
      setError(e instanceof TypeError ? 'Connection interrupted.' : (e as Error).message);
    } finally {
      if (active.current === controller) {
        active.current = undefined;
        setBusy(false);
      }
    }
  }
  useEffect(() => {
    if (!input && hasPdfSession()) void start();
    return () => {
      active.current?.abort();
      active.current = undefined;
    };
  }, []);
  function cancel() {
    sessionStorage.removeItem(session);
    location.reload();
  }
  const cancelDraft = () => navigate('/', { replace: true });
  const canProceed = available && consent && !!file && !!eventName && !!feePerParticipant;
  if (checkout) {
    if (!reviewing || !canProceed || !eventName || !feePerParticipant)
      return <CheckoutUnavailable />;
    return (
      <CheckoutPage
        input={input}
        eventName={eventName}
        fee={feePerParticipant}
        edit={() => {
          back?.();
          navigate('/register', { replace: true });
        }}
        cancel={cancelDraft}
      />
    );
  }
  if (state === 'complete' && result) return <Success result={result} />;
  return (
    <section className={panel}>
      {busy ? (
        <Progress state={state} attempt={attempt} />
      ) : (
        <h2 className="text-2xl font-bold">
          {reviewing ? 'Review and consent' : missing ? 'Payment confirmed' : 'Resume registration'}
        </h2>
      )}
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
              if (next) void start(next);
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
            className="w-full rounded p-2 text-black"
            value={key}
            onChange={(e) => setKey(e.target.value.trim())}
          />
          <button className={button} disabled={!key} onClick={() => start()}>
            {error ? 'Retry' : 'Check registration'}
          </button>{' '}
          <button onClick={cancel}>Forget session</button>
        </>
      )}
      {reviewing && feePerParticipant !== undefined && (
        <PdfReview
          input={input}
          file={file}
          feePerParticipant={feePerParticipant}
          editTeam={editTeam}
          back={back}
          consent={consent}
          setConsent={(checked) => setAcceptedFee(checked ? feePerParticipant : undefined)}
          available={available}
          retry={retry ? state : undefined}
          proceed={() => {
            if (canProceed) navigate('/checkout');
          }}
          cancel={cancelDraft}
        />
      )}

      {error && (
        <>
          <p role="alert" className="text-rose-600 dark:text-rose-300">
            {error} Do not pay again. {!missing && 'Retry checks your existing order.'}
          </p>
          {(input || state) && !missing && (
            <button className={button} onClick={() => start()}>
              Retry
            </button>
          )}
        </>
      )}
    </section>
  );
}

const stages = [
  'Verifying payment...',
  'Securing your documents...',
  'Preparing your credentials...',
  'Finalizing registration...',
];
function Progress({ state, attempt }: { state?: Result['status']; attempt: number }) {
  // Credential creation and finalization share a single atomic backend request.
  const [finalizing, setFinalizing] = useState(false);
  useEffect(() => {
    if (state !== 'stored') return;
    const timer = setTimeout(() => setFinalizing(true), 600);
    return () => clearTimeout(timer);
  }, [state]);
  const current = state === 'stored' ? (finalizing ? 3 : 2) : state === 'paid' ? 1 : 0;
  return (
    <>
      <ol className="space-y-3" aria-label="Registration progress">
        {stages.map((label, i) => (
          <li
            key={label}
            aria-current={i === current ? 'step' : undefined}
            className={'flex items-center gap-3 ' + (i === current ? 'font-bold' : 'opacity-75')}
          >
            <span
              aria-hidden
              className={
                'grid size-6 place-items-center rounded-full border-2 ' +
                (i === current
                  ? 'motion-safe:animate-spin border-pink-500 border-t-transparent'
                  : '')
              }
            >
              {i < current ? '✓' : i === current ? '' : i + 1}
            </span>
            {label}
          </li>
        ))}
      </ol>
      <p role="status">
        {stages[current]}{' '}
        {attempt
          ? 'Retrying automatically (' + attempt + '/3).'
          : 'Keep this tab open. Do not pay again.'}
      </p>
    </>
  );
}
