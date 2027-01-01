import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Crown,
  FileCheck2,
  Flower2,
  Pencil,
  ReceiptIndianRupee,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { DocumentPreview } from './DocumentPreview';
import type { ParticipantFormInput } from '../lib/types';

export type ReviewInput = {
  teamName: string;
  teamCategory: string;
  collegeName: string;
  participants: ParticipantFormInput[];
};
type Props = {
  input: ReviewInput;
  file?: File;
  feePerParticipant: number;
  editTeam?: () => void;
  back?: () => void;
  consent: boolean;
  setConsent: (value: boolean) => void;
  retry?: string;
  available: boolean;
  proceed: () => void;
  cancel: () => void;
};
const card =
  'min-w-0 space-y-4 rounded-2xl border border-white/70 bg-white/60 p-4 shadow-sm backdrop-blur-md dark:border-white/15 dark:bg-white/5 sm:p-5';
const accent = 'text-[#ac084f] dark:text-[#ff9fca]';
const heading =
  'flex items-center gap-2 text-lg font-semibold tracking-tight [&>svg]:shrink-0 [&>svg]:text-[#c80858] dark:[&>svg]:text-[#ff9fca]';
const outline =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-pink-500/40 px-4 font-semibold transition-colors hover:bg-pink-400/10 motion-reduce:transition-none';
export function PolicyLink({ to, children }: { to: string; children: string }) {
  return (
    <Link
      to={to}
      target="_blank"
      rel="noopener noreferrer"
      title="Opens in a new tab"
      className={'font-semibold underline underline-offset-2 ' + accent}
    >
      {children}
    </Link>
  );
}
function Field({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-slate-600 dark:text-[#cec8df]">{label}</dt>
      <dd className="mt-0.5 font-medium">{value}</dd>
    </div>
  );
}
export function PdfReview({
  input,
  file,
  feePerParticipant,
  editTeam,
  back,
  consent,
  setConsent,
  retry,
  available,
  proceed,
  cancel,
}: Props) {
  const { participants } = input;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  return (
    <div className="min-w-0 space-y-6 text-base [overflow-wrap:anywhere]">
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className={heading}>
            <Flower2 size={21} />
            Team Overview
          </h3>
          <button
            type="button"
            className={
              'flex items-center gap-1 rounded-lg px-2 py-2 text-sm font-semibold hover:bg-pink-400/10 ' +
              accent
            }
            onClick={editTeam}
          >
            <Pencil size={15} />
            Edit
          </button>
        </div>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Field label="Team name" value={input.teamName} />
          <Field
            label="Team category"
            value={input.teamCategory === 'internal' ? 'Internal team' : 'External team'}
          />
          <Field label="College name" value={input.collegeName} />
          <Field label="Number of participants" value={participants.length} />
        </dl>
      </section>
      <section className="space-y-3">
        <h3 className={heading}>
          <Users size={21} />
          Participant Details
        </h3>
        <div className="grid gap-4 md:grid-cols-2">
          {participants.map((p, i) => (
            <article key={i} className={card + (participants.length === 1 ? ' md:col-span-2' : '')}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-pink-400/20 pb-3">
                <h4 className="font-semibold">Participant {i + 1}</h4>
                {i === 0 && p.is_leader && (
                  <span
                    className={
                      'inline-flex items-center gap-1 rounded-full bg-pink-400/15 px-3 py-1 text-sm font-semibold ' +
                      accent
                    }
                  >
                    <Crown size={15} />
                    Team Leader
                  </span>
                )}
              </div>
              <dl className={'grid gap-3 ' + (participants.length === 1 ? 'md:grid-cols-2' : '')}>
                <Field label="Full name" value={p.full_name} />
                <Field label="Username" value={p.ctf_username} />
                <Field label="Email address" value={p.email} />
                <Field label="Phone number" value={p.phone_number} />
                <Field label="College name" value={p.college_name} />
              </dl>
            </article>
          ))}
        </div>
      </section>
      <section className={card}>
        <h3 className={heading}>
          <FileCheck2 size={21} />
          Submitted Document
        </h3>
        {file && (
          <DocumentPreview
            file={file}
            count={participants.length}
            participants={participants.map((p) => p.full_name)}
          />
        )}
        <p className="text-sm">
          Your PDF uploads automatically once payment is confirmed. Keep this tab open.
        </p>
      </section>
      <section className={card}>
        <h3 className={heading}>
          <ReceiptIndianRupee size={21} />
          Payment Summary
        </h3>
        <dl className="space-y-2 tabular-nums">
          <div className="flex justify-between gap-2">
            <dt>Registration fee per participant</dt>
            <dd>₹{feePerParticipant}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Participants</dt>
            <dd>{participants.length}</dd>
          </div>
          <div
            className={
              'flex flex-wrap justify-between gap-2 border-t border-pink-400/25 pt-3 text-xl font-bold ' +
              accent
            }
          >
            <dt>Total payable</dt>
            <dd>₹{feePerParticipant * participants.length}</dd>
          </div>
        </dl>
      </section>
      <section className={card}>
        <h3 className={heading}>
          <ShieldCheck size={21} />
          Consent
        </h3>
        <label className="flex cursor-pointer items-start gap-3 leading-relaxed">
          <input
            className="mt-1 h-5 w-5 shrink-0 cursor-pointer accent-[#c80858]"
            type="checkbox"
            required
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
          />
          <span>
            I confirm that the registration details and uploaded ID proofs are accurate and agree to
            the <PolicyLink to="/terms">Terms and Conditions</PolicyLink>,{' '}
            <PolicyLink to="/privacy">Privacy Policy</PolicyLink> and{' '}
            <PolicyLink to="/refund-policy">Refund Policy</PolicyLink>.
          </span>
        </label>
      </section>
      {retry && (
        <p role="status">Payment {retry}. Your details are still here until you refresh.</p>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:justify-between">
        <button
          type="button"
          className={outline}
          onClick={() => {
            back?.();
            window.scrollTo(0, 0);
          }}
        >
          <ArrowLeft size={18} />
          Back to Edit
        </button>
        <button
          type="button"
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#c80858] px-5 py-3 font-semibold text-white shadow-md transition-colors enabled:hover:bg-[#a60649] disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
          disabled={!available || !consent || !file}
          onClick={proceed}
        >
          Proceed to Payment
          <ArrowRight size={18} />
        </button>
      </div>
      <p className="text-sm leading-relaxed text-slate-700 dark:text-[#cec8df] sm:text-right">
        Registration fees are non-refundable except under the circumstances specified in our{' '}
        <PolicyLink to="/refund-policy">Refund Policy</PolicyLink>.
      </p>
      {!available && (
        <p role="status">
          Checkout is unavailable. Check registration availability and team details.
        </p>
      )}
      <CancelRegistration cancel={cancel} />
    </div>
  );
}

export function CancelRegistration({ cancel }: { cancel: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        className="mx-auto block min-h-11 text-sm font-medium text-rose-700 hover:underline dark:text-rose-200"
        onClick={() => dialog.current?.showModal()}
      >
        Cancel Registration
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="cancel-title"
        className="m-auto w-96 max-w-[92vw] space-y-4 rounded-2xl bg-[#fff8fc] p-6 text-slate-900 shadow-xl backdrop:bg-slate-950/70 dark:bg-[#211a31] dark:text-white"
      >
        <h3 id="cancel-title" className="text-lg font-bold">
          Cancel registration?
        </h3>
        <p>You’ll lose your team details and selected PDF.</p>
        <div className="flex flex-wrap gap-3">
          <button type="button" className={outline} onClick={() => dialog.current?.close()}>
            Keep editing
          </button>
          <button
            type="button"
            className="rounded-xl bg-rose-700 px-3 py-2 font-semibold text-white"
            onClick={cancel}
          >
            Confirm cancellation
          </button>
        </div>
      </dialog>
    </>
  );
}
