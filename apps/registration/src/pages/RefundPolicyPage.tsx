import { ReceiptIndianRupee, MessageSquare, Mail, Phone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ORGANIZER_CONTACT_EMAIL } from '../lib/constants';
import type { EventConfig } from '../lib/types';

const emphasis = 'font-bold text-raspberry dark:text-raspberry-rose';
const link =
  'inline-flex min-h-11 max-w-full items-center gap-2 font-semibold underline underline-offset-4 hover:text-raspberry dark:hover:text-raspberry-rose';
const sections = [
  {
    title: 'Non-Refundable Registration',
    items: [
      'All registration fees are non-refundable once registration is confirmed, except as specified below.',
      'Refunds will not be provided if a team voluntarily cancels its registration, fails to attend the event or is disqualified for violating event rules and regulations.',
    ],
  },
  {
    title: 'Full Refund Eligibility',
    intro: 'A full refund will be provided in the following circumstances:',
    items: [
      'The organisers officially cancel the event.',
      'Duplicate payments are made for the same registration.',
      'Payment fails, but the amount is deducted from the participant’s account.',
    ],
  },
  {
    title: 'Postponement or Rescheduling',
    items: [
      'If the event is postponed or rescheduled, existing registrations automatically remain valid for the revised dates.',
      'Teams unable to participate on the revised dates may request a refund by providing a valid reason.',
      'These refund requests are subject to verification and approval by the organising team.',
    ],
  },
  {
    title: 'Team Modifications',
    items: [
      <>
        Teams may replace registered members or update their registration details until the{' '}
        <strong className={emphasis}>official registration closing date</strong>.
      </>,
      'Communicate any changes through the designated support channel.',
      'Teams are encouraged to make changes as an alternative to cancelling their registration.',
    ],
  },
  {
    title: 'Refund Request & Processing',
    items: [
      'To request a refund, you must create a support ticket on our official Discord server.',
      'Provide your registration details and transaction ID for verification.',
      <>
        Submit your request <strong className={emphasis}>within 7 days</strong> of the applicable
        refund event or payment transaction.
      </>,
      <>
        Once approved, refunds will be processed to the original payment account{' '}
        <strong className={emphasis}>within 7–10 working days</strong>.
      </>,
    ],
  },
];

export function RefundPolicyPage({ config }: { config: EventConfig }) {
  const email = config.contact_email?.trim() || ORGANIZER_CONTACT_EMAIL;
  const discord = config.discord_invite_url?.trim();
  const phones = [
    config.contact_phone,
    config.staff_coordinator_phone,
    config.student_coordinator_1_phone,
    config.student_coordinator_2_phone,
  ]
    .map((value) =>
      value
        ?.split(/[,;/|\n]/)
        .map((part) => part.trim())
        .filter((part) => /^\+?\d{7,15}$/.test(part.replace(/[\s().-]/g, ''))),
    )
    .find((numbers) => numbers?.length);

  return (
    <article className="relative z-20 mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
      <header className="flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-raspberry/15 text-raspberry dark:bg-raspberry/25 dark:text-raspberry-rose">
          <ReceiptIndianRupee className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <p className="font-orbitron text-xs font-bold uppercase tracking-[0.24em] text-raspberry dark:text-raspberry-rose">
            Registration fees
          </p>
          <h1 className="font-orbitron text-2xl font-extrabold sm:text-3xl">Refund Policy</h1>
        </div>
      </header>
      <div className="mt-8 space-y-5 text-sm leading-relaxed text-deep-violet/85 dark:text-dark-lavender">
        {sections.map(({ title, intro, items }, index) => (
          <section key={title} className="glass-panel rounded-2xl p-5 sm:p-6">
            <h2 className="font-orbitron text-lg font-bold text-deep-violet dark:text-dark-text">
              {index + 1}. {title}
            </h2>
            {intro && <p className="mt-3">{intro}</p>}
            <ul className="mt-3 list-disc space-y-2 pl-5 marker:text-raspberry dark:marker:text-raspberry-rose">
              {items.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </section>
        ))}
        <section className="glass-panel space-y-4 rounded-2xl p-5 sm:p-6">
          <h2 className="font-orbitron text-lg font-bold text-deep-violet dark:text-dark-text">
            6. Contact &amp; Support
          </h2>
          <p>
            Contact the organising team for registration queries, refund requests or assistance.
            Submit refund requests through a Discord support ticket.
          </p>
          <div className="flex flex-col items-start gap-2">
            {discord && /^https:\/\//i.test(discord) ? (
              <a
                href={discord}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#ac084f] px-4 py-2 font-semibold text-white transition hover:bg-[#900740]"
              >
                <MessageSquare size={18} aria-hidden="true" /> Open Discord support
              </a>
            ) : (
              <p>Discord invite unavailable. Contact the organisers for an invite.</p>
            )}
            <a href={`mailto:${email}`} className={link}>
              <Mail size={18} className="shrink-0" aria-hidden="true" />
              <span className="break-all">{email}</span>
            </a>
            {phones ? (
              phones.map((number) => (
                <a key={number} href={`tel:${number.replace(/[\s().-]/g, '')}`} className={link}>
                  <Phone size={18} aria-hidden="true" />
                  {number}
                </a>
              ))
            ) : (
              <Link to="/contact" className={link}>
                View the coordinator directory
              </Link>
            )}
          </div>
          <p className="border-t border-raspberry/20 pt-4 font-semibold">
            The organising team’s decision regarding refund eligibility and approval will be final.
          </p>
        </section>
      </div>
    </article>
  );
}
