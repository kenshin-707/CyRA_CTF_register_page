import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Crown,
  FileCheck2,
  Flower2,
  Pencil,
  ReceiptIndianRupee,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { DocumentPreview } from '../registration/DocumentPreview';
import { CancelRegistration, PolicyLink, type ReviewInput } from '../registration/PdfReview';

const card = 'glass-panel min-w-0 rounded-3xl p-5 sm:p-7';
const muted = 'text-sm text-slate-700 dark:text-dark-lavender';
const accent = 'text-[#ac084f] dark:text-[#ff9fca]';
const heading = 'flex items-center gap-2.5 font-orbitron text-lg font-bold';
const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

export function CheckoutUnavailable() {
  return (
    <section className="relative z-20 mx-auto my-14 max-w-xl px-4">
      <div className={card}>
        <h1 className={heading}>Checkout unavailable</h1>
        <p className="my-4 leading-relaxed">
          Checkout requires an open registration and completed participant details in this tab.
          Return to registration to continue or resume a paid order.
        </p>
        <Link
          to="/register"
          replace
          className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-indigo-brand px-4 font-semibold text-white"
        >
          <ArrowLeft size={18} /> Return to Registration
        </Link>
      </div>
    </section>
  );
}

export function CheckoutPage({
  input,
  file,
  eventName,
  fee,
  consent,
  onConsentChange,
  available = true,
  busy = false,
  notice,
  onPayNow,
  edit,
  cancel,
}: {
  input: ReviewInput;
  file?: File;
  eventName: string;
  fee: number;
  consent: boolean;
  onConsentChange: (value: boolean) => void;
  available?: boolean;
  busy?: boolean;
  notice?: string;
  onPayNow: () => void;
  edit: () => void;
  cancel: () => void;
}) {
  const reduce = useReducedMotion();
  const members = input.participants;
  const leader = members[0];
  const total = inr.format(fee * members.length);
  const details = [
    ['Team name', input.teamName],
    ['Team category', input.teamCategory === 'internal' ? 'Internal' : 'External'],
    ['College', input.collegeName],
    ['Participants', members.length],
    ['Team leader', leader.full_name],
    ['Leader email', leader.email],
    ...(leader.phone_number ? [['Leader phone', leader.phone_number]] : []),
  ];

  const handlePayClick = () => {
    if (busy || !available || !consent) return;
    onPayNow();
  };

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28 }}
      className="space-y-6 text-deep-violet [overflow-wrap:anywhere] dark:text-dark-text"
    >
      <header>
        <p
          className={
            'flex items-center gap-2 font-mono text-xs uppercase tracking-widest ' + accent
          }
        >
          <Flower2 size={17} aria-hidden /> Final Review &amp; Checkout
        </p>
        <h1 className="mt-2 font-orbitron text-3xl font-extrabold sm:text-4xl">Checkout</h1>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[1.25fr_1fr]">
        <div className="min-w-0 space-y-5">
          <section className={card}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className={heading}>
                <Users className={accent} size={21} /> Registration Preview
              </h2>
              <button
                type="button"
                onClick={edit}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-pink-500/40 px-3.5 text-sm font-semibold hover:bg-pink-400/10"
              >
                <Pencil size={15} /> Edit Registration
              </button>
            </div>
            <p className={'mt-2 font-semibold ' + accent}>{eventName}</p>
            <dl className="my-5 grid gap-4 sm:grid-cols-2">
              {details.map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className={muted}>{label}</dt>
                  <dd className="mt-1 font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            <h3 className="border-t border-indigo-brand/15 pt-4 font-semibold dark:border-white/15">
              All Participants ({members.length})
            </h3>
            <div className="mt-3 space-y-3">
              {members.map((member, i) => (
                <article
                  key={i}
                  className="rounded-2xl border border-white/60 bg-white/45 p-3.5 text-sm dark:border-white/10 dark:bg-white/[0.04]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold">
                      <span
                        className={'rounded-lg bg-pink-400/10 px-2 py-0.5 font-mono text-xs ' + accent}
                      >
                        0{i + 1}
                      </span>
                      <span>{member.full_name}</span>
                    </div>
                    {(member.is_leader || i === 0) && (
                      <span
                        className={
                          'inline-flex items-center gap-1 rounded-full bg-pink-400/15 px-2.5 py-0.5 text-xs font-semibold ' +
                          accent
                        }
                      >
                        <Crown size={13} /> Team Leader
                      </span>
                    )}
                  </div>
                  <dl className="mt-2 grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
                    {member.ctf_username && (
                      <div>
                        <dt className="inline text-slate-600 dark:text-[#cec8df]">Username: </dt>
                        <dd className="inline font-mono font-medium">{member.ctf_username}</dd>
                      </div>
                    )}
                    <div>
                      <dt className="inline text-slate-600 dark:text-[#cec8df]">Email: </dt>
                      <dd className="inline font-medium">{member.email}</dd>
                    </div>
                    {member.phone_number && (
                      <div>
                        <dt className="inline text-slate-600 dark:text-[#cec8df]">Phone: </dt>
                        <dd className="inline font-mono font-medium">{member.phone_number}</dd>
                      </div>
                    )}
                    {member.college_name && (
                      <div>
                        <dt className="inline text-slate-600 dark:text-[#cec8df]">College: </dt>
                        <dd className="inline font-medium">{member.college_name}</dd>
                      </div>
                    )}
                  </dl>
                </article>
              ))}
            </div>
          </section>

          <section className={card}>
            <h2 className={heading}>
              <FileCheck2 size={21} className={accent} /> Selected ID Proof PDF
            </h2>
            {file ? (
              <div className="mt-4 space-y-3">
                <DocumentPreview
                  file={file}
                  count={members.length}
                  participants={members.map((m) => m.full_name)}
                />
                <p className={muted}>
                  Your validated PDF remains in this tab and uploads automatically after payment is
                  confirmed.
                </p>
              </div>
            ) : (
              <p className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-500/10 p-3 text-sm font-semibold text-emerald-800 dark:text-emerald-200">
                <CheckCircle2 size={18} className="shrink-0" /> Team PDF validated
              </p>
            )}
          </section>
        </div>

        <section className={card + ' lg:sticky lg:top-24'}>
          <h2 className={heading}>
            <ReceiptIndianRupee size={21} className={accent} /> Payment Summary
          </h2>
          <dl className="my-6 space-y-4 tabular-nums">
            <div className="flex flex-wrap justify-between gap-2">
              <dt>Registration fee</dt>
              <dd>
                {inr.format(fee)} × {members.length}
              </dd>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-pink-400/30 pt-4 font-bold">
              <dt>
                Total payable <span className="text-xs">(INR)</span>
              </dt>
              <dd className={'text-2xl ' + accent}>{total}</dd>
            </div>
          </dl>

          <div className="mb-5 rounded-2xl border border-white/60 bg-white/45 p-4 dark:border-white/10 dark:bg-white/[0.04]">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
              <ShieldCheck size={17} className={accent} /> Consent
            </h3>
            <label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed">
              <input
                className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-[#c80858]"
                type="checkbox"
                required
                checked={consent}
                onChange={(e) => onConsentChange(e.target.checked)}
              />
              <span>
                I confirm that all registration details and ID proofs are accurate and agree to the{' '}
                <PolicyLink to="/terms">Terms and Conditions</PolicyLink>,{' '}
                <PolicyLink to="/privacy">Privacy Policy</PolicyLink>, and{' '}
                <PolicyLink to="/refund-policy">Refund Policy</PolicyLink>.
              </span>
            </label>
          </div>

          <button
            type="button"
            disabled={busy || !available || !consent}
            onClick={handlePayClick}
            className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-[#c80858] px-4 py-3 text-lg font-bold text-white shadow-md transition hover:bg-[#a60649] focus-visible:ring-4 focus-visible:ring-pink-400/50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Pay Now {total} <ArrowRight size={19} />
          </button>
          {notice && (
            <p
              role="status"
              className="mt-4 rounded-xl border border-pink-400/30 bg-pink-400/10 p-4 text-sm font-semibold leading-relaxed"
            >
              {notice}
            </p>
          )}
          <p className={'mt-4 leading-relaxed ' + muted}>
            Registration fees are non-refundable except under the circumstances specified in our{' '}
            <PolicyLink to="/refund-policy">Refund Policy</PolicyLink>.
          </p>
          <p className="my-4 flex flex-wrap gap-x-4 gap-y-2 text-sm">
            <PolicyLink to="/terms">Terms and Conditions</PolicyLink>
            <PolicyLink to="/privacy">Privacy Policy</PolicyLink>
          </p>
          <div className="space-y-3 border-t border-indigo-brand/15 pt-4 dark:border-white/15">
            <button
              type="button"
              onClick={edit}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-pink-500/40 px-4 text-sm font-semibold hover:bg-pink-400/10"
            >
              <Pencil size={15} /> Edit Registration
            </button>
            <CancelRegistration cancel={cancel} />
          </div>
        </section>
      </div>
    </motion.div>
  );
}
