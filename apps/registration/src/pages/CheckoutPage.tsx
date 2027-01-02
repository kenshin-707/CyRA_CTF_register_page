import { FEE_PER_PARTICIPANT_INR } from '../lib/constants';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Flower2,
  Pencil,
  ReceiptIndianRupee,
  Users,
} from 'lucide-react';
import { CancelRegistration, PolicyLink, type ReviewInput } from '../registration/PdfReview';
import { beginCollegePayment } from '../services/collegePayment';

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
          Checkout requires an open registration and a completed review in this tab. Return to
          registration to continue or resume a paid order.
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

type OrderDisplay = Pick<ReviewInput, 'teamName' | 'teamCategory' | 'collegeName'> & {
  participants: { full_name: string; email: string }[];
};

export function CheckoutPreview() {
  return (
    <main className="public-ui min-h-screen bg-pink-50 px-4 py-10 dark:bg-dark-bg">
      <div className="mx-auto max-w-5xl">
        <p className="mb-6 rounded-2xl bg-indigo-brand p-4 font-semibold text-white">
          Read-only checkout preview · Synthetic team details · Payment integration pending.
          No registration or payment can be made here.
        </p>
        <CheckoutPage
          preview
          eventName="CyRA CTF 1.0"
          fee={FEE_PER_PARTICIPANT_INR}
          input={{
            teamName: 'Demo Sakura',
            teamCategory: 'external',
            collegeName: 'Example College',
            participants: [
              { full_name: 'Demo Leader', email: 'leader@example.invalid' },
              { full_name: 'Demo Member', email: 'member@example.invalid' },
            ],
          }}
        />
      </div>
    </main>
  );
}

export function CheckoutPage({
  preview,
  input,
  eventName,
  fee,
  edit,
  cancel,
}: {
  input: OrderDisplay;
  eventName: string;
  fee: number;
} & (
  | { preview: true; edit?: never; cancel?: never }
  | { preview?: false; edit: () => void; cancel: () => void }
)) {
  const [notice, setNotice] = useState('');
  const reduce = useReducedMotion();
  const members = input.participants;
  const leader = members[0];
  const total = inr.format(fee * members.length);
  const details = [
    ['Team name', input.teamName],
    ['Team category', input.teamCategory === 'internal' ? 'Internal' : 'External'],
    ['Team leader', leader.full_name],
    ['Leader email', leader.email],
    ['College', input.collegeName],
    ['Participants', members.length],
  ];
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
          <Flower2 size={17} aria-hidden /> Step 05 / 05
        </p>
        <h1 className="mt-2 font-orbitron text-3xl font-extrabold sm:text-4xl">Checkout</h1>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[1.25fr_1fr]">
        <section className={card}>
          <h2 className={heading}>
            <Users className={accent} size={21} /> Order Summary
          </h2>
          <p className={'mt-2 font-semibold ' + accent}>{eventName}</p>
          <dl className="my-6 grid gap-4 sm:grid-cols-2">
            {details.map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className={muted}>{label}</dt>
                <dd className="mt-1 font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          <h3 className="border-t border-indigo-brand/15 pt-4 font-semibold dark:border-white/15">
            Team members
          </h3>
          <ol className="my-3 space-y-2">
            {members.map((member, i) => (
              <li key={i} className="flex items-center gap-3">
                <span className={'rounded-lg bg-pink-400/10 px-2 py-1 font-mono text-xs ' + accent}>
                  0{i + 1}
                </span>
                {member.full_name}
              </li>
            ))}
          </ol>
          {preview ? <p className="mt-5">Demo only · No document collected.</p> : <>
          <p className="mt-5 flex items-center gap-2 rounded-xl bg-emerald-500/10 p-3 text-sm font-semibold text-emerald-800 dark:text-emerald-200">
            <CheckCircle2 size={18} className="shrink-0" /> Team PDF validated
          </p>
          <p className={'mt-2 ' + muted}>Your PDF stays in this tab until payment is confirmed.</p>
          <button
            type="button"
            onClick={edit}
            className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl border border-pink-500/40 px-4 font-semibold hover:bg-pink-400/10"
          >
            <Pencil size={16} /> Edit Registration
          </button>
          </>}
        </section>
        <section className={card}>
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
          <button
            type="button"
            disabled={preview}
            onClick={preview ? undefined : () => setNotice(beginCollegePayment())}
            className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-[#c80858] px-4 py-3 text-lg font-bold text-white shadow-md transition hover:bg-[#a60649] focus-visible:ring-4 focus-visible:ring-pink-400/50"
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
          {!preview && <CancelRegistration cancel={cancel} />}
        </section>
      </div>
    </motion.div>
  );
}
