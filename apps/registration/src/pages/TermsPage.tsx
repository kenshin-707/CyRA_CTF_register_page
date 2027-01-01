import {pdfMode} from '../registration/pdfMode';
import { Scale } from 'lucide-react';
import { Link } from 'react-router-dom';
import { HOST_COLLEGE_NAME } from '../lib/constants';
import type { EventConfig } from '../lib/types';

const termsSections = (config: EventConfig) => [
  {
    title: '1. Registration Eligibility and Requirements',
    body: [
      `CyRA CTF 1.0 is open to eligible students participating under the appropriate classification track. Students of ${HOST_COLLEGE_NAME} must register under the Internal track, while participants from other institutions must register under the External track.`,
      pdfMode ? 'Each participant must provide accurate contact, college and student information. The team must prepare one legible PDF containing one college ID per page in participant order.' : 'Each participant must provide accurate personal information, a valid email address for receiving registration confirmation and CTF credentials, an active phone number, college details, and a legible college ID image.',
      'Duplicate registrations by the same individual across multiple teams or falsified identity records are not permitted.',
    ],
  },
  {
    title: '2. Team Formation and Participation',
    body: [
      'A registered team must consist of at least 1 participant (solo) and at most 4 participants, including the team leader.',
      'All team members participating in Round 1 and Round 2 must be listed on the registration submission before the registration deadline. Team rosters cannot be covertly substituted after submission without organizer approval.',
      'Internal college teams compete exclusively within the internal track and are not included in the external teams’ prize pool.',
    ],
  },
  {
    title: '3. Registration Fee and Payment Verification',
    body: [
      `The registration fee is ₹${config.fee_per_participant_inr} per participant. The team pays ₹${config.min_team_size * config.fee_per_participant_inr} to ₹${config.max_team_size * config.fee_per_participant_inr}, depending on team size.`,
      pdfMode ? 'The gateway must confirm the full team fee before the team can upload IDs. Keep the payment reference for support.' : 'Teams must submit valid payment transaction references and clear transaction proof during registration. Organizers reserve the right to audit payment records and reject or hold registrations with unverifiable, duplicated, or mismatched transactions.',
    ],
  },
  {
    title: '4. Competition Participation Rules',
    body: [
      'All participants must follow the official Competition Rules published on the Rules & FAQ page, including restrictions against infrastructure attacks, flag sharing, automated service disruption, and brute-force attacks on challenge platforms.',
      pdfMode ? 'Save the credentials shown once after registration. Share each login only with its assigned participant.' : 'Individual CTFd login credentials sent after registration are strictly confidential and intended only for the named participant.',
    ],
  },
  {
    title: '5. Disqualification Conditions',
    body: [
      'The organizing committee may revoke credentials, deduct points, or disqualify an individual or entire team without refund if a participant engages in cheating, credential sharing, platform exploitation outside challenge scope, harassment, identity misrepresentation, or payment fraud.',
    ],
  },
  {
    title: '6. Prize Eligibility and Distribution',
    body: [
      'Cash awards, certificates, and special non-cash honors (such as First Blood God recognition) are awarded only to eligible, verified teams that complete the competition in compliance with all rules.',
      'Physical presence and valid institutional ID verification at the Seminar Hall may be required for offline final awards, certificates, and prize distribution.',
    ],
  },
  {
    title: '7. Organizer Decisions and Dispute Handling',
    body: [
      'Any technical issue, challenge ambiguity, scoring discrepancy, or rule violation concern must be reported promptly through official organizer channels during the event.',
      'Decisions made by the CyRA Community organizing committee and faculty coordinators regarding flag acceptance, tie-breaking, eligibility, and rule enforcement are final.',
    ],
  },
  {
    title: '8. Changes or Cancellation of the Event',
    body: [
      'Organizers reserve the right to adjust competition schedules, challenge availability, venue logistics, or event format in response to operational, technical, or institutional circumstances, with notice communicated through official channels.',
    ],
  },
  {
    title: '9. Participant Responsibilities',
    body: [
      'Participants are responsible for ensuring reliable personal hardware, internet access for Round 1 online qualifiers, adherence to venue conduct standards during Round 2 offline finals, and timely attendance at scheduled check-ins and ceremonies.',
    ],
  },
];

export function TermsPage({ config }: { config: EventConfig }) {
  return (
    <div className="relative z-20 mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-brand/15 text-indigo-brand dark:bg-dark-primary/20 dark:text-dark-primary">
          <Scale className="h-5 w-5" />
        </div>
        <div>
          <p className="font-orbitron text-xs font-bold uppercase tracking-[0.24em] text-raspberry dark:text-raspberry-rose">
            Legal &amp; Event Policy
          </p>
          <h1 className="font-orbitron text-3xl font-extrabold text-deep-violet dark:text-dark-text">
            Terms &amp; Conditions
          </h1>
        </div>
      </div>

      <p className="mt-4 text-sm leading-relaxed text-deep-violet/80 dark:text-dark-lavender">
        By registering for or participating in <strong>{config.event_name}</strong> organized by the CyRA Community ({HOST_COLLEGE_NAME}), all participants agree to comply with the terms outlined below.
      </p>

      <div className="mt-8 space-y-5">
        {termsSections(config).map((sec) => (
          <section key={sec.title} className="glass-panel rounded-2xl p-6">
            <h2 className="font-orbitron text-lg font-bold text-deep-violet dark:text-dark-text">
              {sec.title}
            </h2>
            <div className="mt-3 space-y-2.5 text-sm leading-relaxed text-deep-violet/85 dark:text-dark-lavender">
              {sec.body.map((para, idx) => (
                <p key={idx}>{para}</p>
              ))}
            </div>
          </section>
        ))}
      </div>

      <div className="mt-10 flex flex-wrap gap-5 text-sm font-semibold">
        <Link
          to="/privacy"
          className="text-raspberry hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:text-raspberry-rose"
        >
          Read Privacy Policy →
        </Link>
        <Link
          to="/rules"
          className="text-indigo-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-brand/40 dark:text-dark-primary"
        >
          View Rules &amp; FAQ →
        </Link>
        <Link
          to="/contact"
          className="text-indigo-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-brand/40 dark:text-dark-primary"
        >
          Contact Organizers →
        </Link>
      </div>
    </div>
  );
}
