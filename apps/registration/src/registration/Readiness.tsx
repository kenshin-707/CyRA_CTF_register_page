import {windowState} from '../lib/schedule';
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { FileCheck2 } from 'lucide-react';
import { freshSchema } from './pdfMode';
import { hasPdfSession } from './PdfCheckout';
import type { EventConfig, PublicRegistrationStats } from '../lib/types';

function Checklist({ onCancel, onContinue }: { onCancel: () => void; onContinue: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const prior = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      dialog.close();
      document.body.style.overflow = prior;
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="ready-title"
      aria-describedby="ready-summary ready-privacy"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          e.preventDefault();
          onCancel();
          return;
        }
        if (e.key !== 'Tab') return;
        const items = e.currentTarget.querySelectorAll<HTMLElement>('a,button');
        const first = items[0],
          last = items[items.length - 1];
        if (
          e.shiftKey &&
          (document.activeElement === first || document.activeElement === e.currentTarget)
        ) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-3xl border border-indigo-200 bg-white p-5 text-deep-violet shadow-2xl backdrop:bg-slate-950/70 dark:border-white/20 dark:bg-[#181624] dark:text-white sm:p-7"
    >
      <div className="flex items-center gap-3">
        <FileCheck2 aria-hidden className="shrink-0 text-raspberry dark:text-raspberry-rose" />
        <h2 id="ready-title" className="text-xl font-bold">
          Before you register
        </h2>
      </div>
      <div id="ready-summary" className="my-4 space-y-3 leading-relaxed">
        <p>
          Teams have <strong>1–4 members</strong>. Prepare one unencrypted PDF under 3 MB (strictly below
          3,000,000 bytes).
        </p>
        <p>
          Include one readable college ID per page, team leader first, in participant order. A
          four-person team needs four pages.
        </p>
        <p>Get each member’s permission before including their ID.</p>
      </div>
      <div className="rounded-xl bg-indigo-50 p-4 text-sm leading-relaxed dark:bg-white/5">
        <p id="ready-privacy">
          We use college IDs to verify student eligibility for CyRA CTF. Your PDF stays on this device
          until payment is confirmed. We then store it privately in Google Drive. Authorized
          administrators can review it. Contact the organizers about access, corrections or deletion.
        </p>
        <a
          className="mt-2 inline-block font-semibold underline"
          href="/privacy"
          target="_blank"
          rel="noopener noreferrer"
        >
          Privacy Policy (opens in a new tab)
        </a>
      </div>
      <div className="mt-5 flex justify-end gap-3 font-semibold">
        <button type="button" onClick={onCancel} className="rounded-xl border border-current px-4 py-3">
          Cancel
        </button>
        <button
          type="button"
          onClick={onContinue}
          className="rounded-xl bg-indigo-brand px-5 py-3 text-white"
        >
          Continue
        </button>
      </div>
    </dialog>
  );
}

export function useReadiness(
  config: EventConfig,
  stats: PublicRegistrationStats | null,
  loading: boolean,
) {
  const location = useLocation();
  const navigate = useNavigate();
  const here = location.pathname.replace(/\/$/, '').toLowerCase() === '/register';
  const inWizard =
    here ||
    /^\/register\/(?:checkout|payment\/(?:waiting|failed|cancelled)|success)\/*$/i.test(
      location.pathname,
    );
  const [started, setStarted] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [opener, setOpener] = useState<HTMLAnchorElement | null>(null);
  const [recover, setRecover] = useState(false);
  const params = new URLSearchParams(location.search);
  // A return hint selects recovery only. It never supplies a token or asserts success.
  const returning =
    here &&
    ['resume', 'recovery', 'payment_return', 'order_id', 'payment_id'].some((key) => params.has(key));
  const recovery = freshSchema && (recover || (!started && (returning || hasPdfSession())));
  const open =
    !loading &&
    stats?.registration_status === 'open' &&
    config.registration_open &&
    config.closure_reason === 'open' &&
    windowState(config)==='open';
  const prompt = freshSchema && open && !started && !recovery;
  const showing = prompt && (!!opener || (here && !cancelled));
  useEffect(() => {
    if (!inWizard) {
      setStarted(false);
      setCancelled(false);
      setRecover(false);
    }
  }, [inWizard]);
  useEffect(() => {
    if (!open) setOpener(null);
  }, [open]);
  useEffect(() => {
    if (here && recovery) setRecover(true);
  }, [here, recovery]);
  function capture(e: MouseEvent<HTMLElement>) {
    // A checkout return link should land on /register before showing its checklist.
    if (inWizard && !here) return;
    if (!prompt || e.button !== 0 || e.metaKey || e.altKey || e.shiftKey || e.ctrlKey) return;
    const link = (e.target as Element).closest<HTMLAnchorElement>('a[href="/register"]');
    if (!link || link.target === '_blank') return;
    e.preventDefault();
    e.stopPropagation();
    setOpener(link);
    setCancelled(false);
  }
  function cancel() {
    setCancelled(here);
    setOpener(null);
    requestAnimationFrame(() => {
      if (opener?.isConnected) opener.focus();
      else
        (
          document.getElementById('start-registration') ??
          document.querySelector<HTMLElement>('[aria-controls="mobile-nav-menu"]')
        )?.focus();
    });
  }
  function begin() {
    setStarted(true);
    setOpener(null);
    if (!here) {
      if (location.pathname === '/') navigate('/#Home', { replace: true });
      navigate('/register');
    }
    requestAnimationFrame(() => document.getElementById('registration-heading')?.focus());
  }
  return {
    capture,
    dialog: showing ? <Checklist onCancel={cancel} onContinue={begin} /> : null,
    started: !freshSchema || started,
    recovery,
    open,
    ask: () => setCancelled(false),
    resume: () => setRecover(true),
  };
}
