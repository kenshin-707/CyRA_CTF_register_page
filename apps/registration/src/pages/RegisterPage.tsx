import { useLocation } from 'react-router-dom';
import { CheckoutUnavailable } from './CheckoutPage';
import { labels } from '../lib/schedule';
import type { useReadiness } from '../registration/Readiness';
import { PdfCheckout, ResumePdf } from '../registration/PdfCheckout';
import { useEffect } from 'react';
import type { EventConfig, PublicRegistrationStats } from '../lib/types';
import { FEE_PER_PARTICIPANT_INR } from '../lib/constants';
import { pdfMode } from '../registration/pdfMode';
import { RegistrationWizard } from '../registration/RegistrationWizard';

export function RegisterPage({
  config,
  stats,
  readiness,
}: {
  readiness: ReturnType<typeof useReadiness>;
  config: EventConfig;
  stats: PublicRegistrationStats | null;
}) {
  const { pathname } = useLocation();
  const normalized = pathname.replace(/\/$/, '').toLowerCase();
  const checkout = normalized === '/register/checkout';
  const paymentOrSuccess =
    normalized === '/register/payment/waiting' ||
    normalized === '/register/payment/failed' ||
    normalized === '/register/payment/cancelled' ||
    normalized === '/register/success';
  const subRoute = checkout || paymentOrSuccess;
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);
  if (checkout && (!readiness.started || readiness.recovery)) return <CheckoutUnavailable />;
  if (paymentOrSuccess && !readiness.started) return <div className="relative z-20 mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8"><PdfCheckout /></div>;
  return (
    <div
      className={`relative z-20 mx-auto px-4 py-12 sm:px-6 lg:px-8 ${subRoute ? 'max-w-5xl' : 'max-w-4xl'}`}
    >
      {!subRoute && (
        <div className="mb-8">
          <p className="font-mono text-xs font-medium text-slate-800 dark:text-[#D5D1E4]">
            CyRA CTF 1.0 · {labels(config).month}
          </p>
          <h1
            id="registration-heading"
            tabIndex={-1}
            className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900 dark:text-[#F5F1FF] sm:text-3xl"
          >
            Team registration
          </h1>
          <p className="mt-1.5 text-sm text-slate-800 dark:text-[#D5D1E4]">
            {pdfMode ? 'Four steps' : 'Five steps'} · 1 to 4 members · ₹
            {(pdfMode && config.fee_per_participant_inr) || FEE_PER_PARTICIPANT_INR} per participant
          </p>
          <p className="mt-2 text-sm">Registration window · {labels(config).registration}</p>
          <p className="mt-2 text-sm">
            Qualifiers · {labels(config).qualifiers} {labels(config).duration}
          </p>
        </div>
      )}

      {readiness.recovery ? (
        <PdfCheckout />
      ) : readiness.started ? (
        <RegistrationWizard config={config} stats={stats} />
      ) : (
        <div className="space-y-4">
          {readiness.open ? (
            <button
              id="start-registration"
              type="button"
              onClick={readiness.ask}
              className="block rounded-xl bg-indigo-brand px-5 py-3 font-semibold text-white"
            >
              Start registration
            </button>
          ) : (
            <p role="status">{stats ? 'Registration closed.' : null}</p>
          )}
          <ResumePdf onResume={readiness.resume} />
        </div>
      )}
    </div>
  );
}
