import type { ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { HOST_COLLEGE_NAME, ORGANIZER_CONTACT_EMAIL } from '../lib/constants';
import type { EventConfig } from '../lib/types';

export function PrivacyPage({ config }: { config: EventConfig }) {
  const officialEmail = config.contact_email?.trim() || ORGANIZER_CONTACT_EMAIL;
  const discordUrl = config.discord_invite_url?.trim() || '';

  const sections: Array<{ title: string; body: ReactNode[] }> = [
    {
      title: '1. Personal & Registration Information We Collect',
      body: [
        'When you submit a team registration for CyRA CTF 1.0, we collect the following participant and team information:',
        '• Team details: team name, competition track (Internal or External), college name, team size, and payment transaction reference ID.',
        '• Participant details: full name, email address, phone number, college name, and chosen CTF username for each team member.',
        '• Uploaded verification documents: college ID card images for each participant and the payment confirmation screenshot or PDF receipt.',
      ],
    },
    {
      title: '2. Why We Collect This Information',
      body: [
        'We collect this information solely to administer CyRA CTF 1.0, verify student eligibility and track classification (Internal vs. External), confirm payment transactions, generate and deliver individual CTFd login credentials, manage offline final check-ins and logistics, and coordinate certificates and awards.',
      ],
    },
    {
      title: '3. Who Can Access Participant Information',
      body: [
        `Access to registration details and uploaded documents is restricted to authorized CyRA Community event administrators, student/staff coordinators, and designated reviewers acting on behalf of ${HOST_COLLEGE_NAME} through the protected administrator portal.`,
        'Public visitors on the homepage cannot access individual participant records, uploaded IDs, payment screenshots, or platform credentials.',
      ],
    },
    {
      title: '4. Event Administration and Communication',
      body: [
        'Email addresses and phone numbers provided during registration are used to deliver registration confirmations, individual CTFd credentials, schedule notifications, verification follow-ups, and offline finale coordination.',
      ],
    },
    {
      title: '5. Organizer Contact for Data & Privacy Requests',
      body: [
        <>
          If you need corrections to your submitted participant information or wish to request removal of your registration data and uploaded documents, please contact the organizing team through our official communication channels:{' '}
          {discordUrl ? (
            <a
              href={discordUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-raspberry underline dark:text-raspberry-rose"
            >
              official CyRA Community Discord server
            </a>
          ) : (
            <Link
              to="/contact"
              className="font-semibold text-raspberry underline dark:text-raspberry-rose"
            >
              official CyRA Community Discord server
            </Link>
          )}
          , by email at{' '}
          <a
            href={`mailto:${officialEmail}`}
            className="font-semibold text-raspberry underline dark:text-raspberry-rose"
          >
            {officialEmail}
          </a>
          , or via the{' '}
          <Link
            to="/contact"
            className="font-semibold text-raspberry underline dark:text-raspberry-rose"
          >
            Contact Page
          </Link>
          .
        </>,
      ],
    },
  ];

  return (
    <div className="relative z-20 mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-raspberry/15 text-raspberry dark:bg-raspberry/25 dark:text-raspberry-rose">
          <Lock className="h-5 w-5" />
        </div>
        <div>
          <p className="font-orbitron text-xs font-bold uppercase tracking-[0.24em] text-raspberry dark:text-raspberry-rose">
            Data Handling Transparency
          </p>
          <h1 className="font-orbitron text-3xl font-extrabold text-deep-violet dark:text-dark-text">
            Privacy Policy
          </h1>
        </div>
      </div>

      <p className="mt-4 text-sm leading-relaxed text-deep-violet/80 dark:text-dark-lavender">
        This Privacy Policy explains how the CyRA Community ({HOST_COLLEGE_NAME}) collects, stores, uses, and manages participant data submitted for <strong>{config.event_name}</strong>.
      </p>

      <div className="mt-8 space-y-5">
        {sections.map((sec) => (
          <section key={sec.title} className="glass-panel rounded-2xl p-6">
            <h2 className="font-orbitron text-lg font-bold text-deep-violet dark:text-dark-text">
              {sec.title}
            </h2>
            <div className="mt-3 space-y-2 text-sm leading-relaxed text-deep-violet/85 dark:text-dark-lavender">
              {sec.body.map((line, idx) => (
                <p key={idx}>{line}</p>
              ))}
            </div>
          </section>
        ))}
      </div>

      <div className="mt-10 flex flex-wrap gap-5 text-sm font-semibold">
        <a
          href={`mailto:${officialEmail}`}
          className="text-raspberry hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:text-raspberry-rose"
        >
          Email: {officialEmail}
        </a>
        <Link
          to="/contact"
          className="text-indigo-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-brand/40 dark:text-dark-primary"
        >
          Contact Page →
        </Link>
        <Link
          to="/terms"
          className="text-indigo-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-brand/40 dark:text-dark-primary"
        >
          Terms &amp; Conditions →
        </Link>
      </div>
    </div>
  );
}
