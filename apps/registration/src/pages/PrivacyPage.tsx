import { pdfMode } from '../registration/pdfMode';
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
      title: '1. Who is responsible',
      body: [
        `The CyRA Community organizing team at ${HOST_COLLEGE_NAME} manages registration for ${config.event_name}. Ask each team member for permission before entering their information or sharing their college ID.`,
      ],
    },
    {
      title: '2. Information we use and why',
      body: [
        'We use the team name, category, college and team size to place the team in the right track. We collect each member’s name, college, CTF username, email address and phone number to manage participation, accounts and event communications.',
        'As you type, the site checks team names, usernames and email addresses for duplicates. We use payment references, amounts and status to reconcile registrations. We also record acceptance of the terms and privacy policy.',
        pdfMode
          ? 'We use one team PDF to verify student eligibility. Include only the required IDs, one readable page per member in registration order.'
          : 'We use college ID images for eligibility checks and payment proof for reconciliation.',
      ],
    },
    {
      title: '3. Where information is stored',
      body: [
        pdfMode
          ? 'Selecting a PDF checks and previews it on your device. The file stays in browser memory until the server confirms payment. Upload then starts automatically. If you close or reload the tab, you may need to select the original file again. The tab may keep a private recovery token in session storage.'
          : 'The site sends verification documents through the registration service.',
        'We store registration and payment records in Supabase. Google Drive holds verification documents privately. The registration service uses Google Apps Script to transfer documents.',
        ...(pdfMode
          ? [
              'Supabase stores the document identifier, file size and integrity checksum. The service checks those details when confirming storage.',
            ]
          : []),
      ],
    },
    {
      title: '4. Who can see your data',
      body: [
        'The public site displays event information and aggregate counts. It does not publish participant lists, uploaded IDs or credentials. Availability checks can indicate that a name or email is already in use.',
        pdfMode
          ? 'Active reviewers can see registration details. Only authorized administrators and super administrators can retrieve the ID PDF through the portal. The service logs document access attempts. Storage and database operators with privileged access can also administer these systems.'
          : 'Authorized organizers review registration details and documents through the protected administrator portal.',
      ],
    },
    {
      title: '5. Credentials and email',
      body: [
        pdfMode
          ? 'Credentials are encrypted in storage and shown once at completion. Save the TXT file privately. Authorized administrators can retrieve or export credentials after password verification. These actions are audited. For recovery, the team leader should open a Discord support ticket and verify team identity.'
          : 'Event administrators manage competition accounts and communicate account information to participants.',
        pdfMode
          ? 'When email delivery is enabled, the confirmation goes to the team leader through Resend. It does not include passwords.'
          : 'We use contact details to send event and verification messages.',
      ],
    },
    {
      title: '6. Retention and deletion',
      body: [
        'Closing registration or finishing the event does not automatically delete IDs, registration records or logs. The organizers have not yet published a retention period or a schedule for removing backup copies.',
        'To request access, corrections or deletion, contact the organizers with your team name and registration reference. Describe the record or document involved. Do not send passwords or ID images in a public channel. A request does not automatically erase records or downloaded copies.',
      ],
    },
    {
      title: '7. Contact the organizers',
      body: [
        <>
          For privacy requests, contact us through the{' '}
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
              organizer contact directory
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
        This Privacy Policy explains how the CyRA Community ({HOST_COLLEGE_NAME}) collects, stores, uses,
        and manages participant data submitted for <strong>{config.event_name}</strong>.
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
