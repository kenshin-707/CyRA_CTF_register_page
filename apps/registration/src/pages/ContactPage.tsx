import { Mail, MessageSquare, Phone, Shield, UserCheck, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { HOST_COLLEGE_NAME, ORGANIZER_CONTACT_EMAIL } from '../lib/constants';
import type { EventConfig } from '../lib/types';

function CoordinatorCard({
  roleLabel,
  name,
  phone,
  email,
  accent,
}: {
  roleLabel: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  accent: 'raspberry' | 'indigo';
}) {
  const badgeClass =
    accent === 'raspberry'
      ? 'border-raspberry/30 bg-raspberry/10 text-raspberry dark:border-raspberry-bright/40 dark:bg-raspberry/20 dark:text-raspberry-rose'
      : 'border-indigo-brand/30 bg-indigo-brand/10 text-indigo-brand dark:border-dark-primary/40 dark:bg-dark-primary/20 dark:text-dark-primary';

  const cleanPhone = phone?.trim() || '';
  const cleanEmail = email?.trim() || '';

  return (
    <div className="glass-panel flex flex-col justify-between rounded-2xl p-6 transition hover:border-raspberry/50 dark:hover:border-raspberry-bright/50">
      <div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider ${badgeClass}`}
        >
          {accent === 'indigo' ? <Shield className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}
          {roleLabel}
        </span>

        <h2 className="mt-4 font-orbitron text-lg font-bold text-deep-violet dark:text-dark-text">
          {name}
        </h2>
      </div>

      <div className="mt-4 space-y-2 border-t border-indigo-brand/15 pt-4 text-sm dark:border-dark-primary/20">
        {cleanPhone ? (
          <a
            href={`tel:${cleanPhone.replace(/\s+/g, '')}`}
            className="flex items-center gap-2 text-deep-violet/85 transition hover:text-raspberry focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:text-dark-lavender dark:hover:text-raspberry-rose"
          >
            <Phone className="h-4 w-4 shrink-0 text-raspberry dark:text-raspberry-rose" />
            <span className="font-mono">{cleanPhone}</span>
          </a>
        ) : (
          <div className="flex items-center gap-2 text-xs text-deep-violet/65 dark:text-dark-lavender/70">
            <Phone className="h-3.5 w-3.5 shrink-0" />
            <span>Phone number configurable via Admin Portal</span>
          </div>
        )}

        {cleanEmail ? (
          <a
            href={`mailto:${cleanEmail}`}
            className="flex items-center gap-2 break-all text-deep-violet/85 transition hover:text-raspberry focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:text-dark-lavender dark:hover:text-raspberry-rose"
          >
            <Mail className="h-4 w-4 shrink-0 text-raspberry dark:text-raspberry-rose" />
            <span>{cleanEmail}</span>
          </a>
        ) : null}
      </div>
    </div>
  );
}

export function ContactPage({ config }: { config: EventConfig }) {
  const officialEmail = config.contact_email?.trim() || ORGANIZER_CONTACT_EMAIL;
  const discordUrl = config.discord_invite_url?.trim() || '';

  const student1Name = config.student_coordinator_1_name?.trim() || 'Student Coordinator 1 (Update in Admin)';
  const student2Name = config.student_coordinator_2_name?.trim() || 'Student Coordinator 2 (Update in Admin)';
  const staffName = config.staff_coordinator_name?.trim() || 'Staff Coordinator (Update in Admin)';

  return (
    <div className="relative z-20 mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="max-w-3xl">
        <p className="font-orbitron text-xs font-bold uppercase tracking-[0.26em] text-raspberry dark:text-raspberry-rose">
          Organizer Directory
        </p>
        <h1 className="mt-2 font-orbitron text-3xl font-extrabold text-deep-violet dark:text-dark-text sm:text-4xl">
          Contact CyRA CTF 1.0
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-deep-violet/80 dark:text-dark-lavender sm:text-base">
          Reach out to our coordinators at {HOST_COLLEGE_NAME} or join our official communication channels for registration assistance, technical clarifications, and event updates.
        </p>
      </div>

      {/* Coordinators: 2 Student Coordinators + 1 Staff Coordinator */}
      <div className="mt-10 grid gap-6 md:grid-cols-3">
        <CoordinatorCard
          roleLabel="Student Coordinator 1"
          name={student1Name}
          phone={config.student_coordinator_1_phone}
          email={config.student_coordinator_1_email}
          accent="raspberry"
        />
        <CoordinatorCard
          roleLabel="Student Coordinator 2"
          name={student2Name}
          phone={config.student_coordinator_2_phone}
          email={config.student_coordinator_2_email}
          accent="raspberry"
        />
        <CoordinatorCard
          roleLabel="Staff Coordinator"
          name={staffName}
          phone={config.staff_coordinator_phone}
          email={config.staff_coordinator_email}
          accent="indigo"
        />
      </div>

      {/* Official Email & Discord Server */}
      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <div className="glass-panel rounded-2xl p-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-raspberry/15 text-raspberry dark:bg-raspberry/25 dark:text-raspberry-rose">
              <Mail className="h-5 w-5" />
            </div>
            <div>
              <span className="font-mono text-xs font-semibold uppercase tracking-widest text-raspberry dark:text-raspberry-rose">
                Official Email
              </span>
              <h2 className="font-orbitron text-lg font-bold text-deep-violet dark:text-dark-text">
                CyRA CTF Support Desk
              </h2>
            </div>
          </div>
          <p className="mt-3 text-sm text-deep-violet/80 dark:text-dark-lavender">
            For registration verification, credential delivery issues, payment inquiries, or privacy requests:
          </p>
          <a
            href={`mailto:${officialEmail}`}
            className="mt-4 inline-flex items-center gap-2 rounded-xl border border-white/60 bg-white/60 px-4 py-2.5 text-sm font-semibold text-deep-violet backdrop-blur-md transition hover:border-raspberry hover:text-raspberry focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:border-white/15 dark:bg-white/5 dark:text-dark-text dark:hover:border-raspberry-bright dark:hover:text-raspberry-rose"
          >
            <Mail className="h-4 w-4 text-raspberry dark:text-raspberry-rose" />
            {officialEmail}
          </a>
        </div>

        <div className="glass-panel rounded-2xl p-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-brand/15 text-indigo-brand dark:bg-dark-primary/20 dark:text-dark-primary">
              <MessageSquare className="h-5 w-5" />
            </div>
            <div>
              <span className="font-mono text-xs font-semibold uppercase tracking-widest text-indigo-brand dark:text-dark-primary">
                Community &amp; Announcements
              </span>
              <h2 className="font-orbitron text-lg font-bold text-deep-violet dark:text-dark-text">
                Official Discord Server
              </h2>
            </div>
          </div>
          <p className="mt-3 text-sm text-deep-violet/80 dark:text-dark-lavender">
            Join the official CyRA Community Discord server for live competition updates, challenge announcements, and support tickets.
          </p>
          {discordUrl ? (
            <a
              href={discordUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-brand px-5 py-2.5 font-orbitron text-xs font-bold uppercase tracking-wider text-white transition hover:bg-raspberry focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/50 dark:hover:bg-raspberry-bright"
            >
              <Users className="h-4 w-4" />
              Join Official Discord
            </a>
          ) : (
            <p className="mt-4 rounded-xl border border-white/55 bg-white/45 px-4 py-2.5 text-xs text-deep-violet/80 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.04] dark:text-dark-lavender">
              Official Discord invitation link will be published here once configured by the organizers.
            </p>
          )}
        </div>
      </div>

      <div className="mt-10 flex flex-wrap gap-4 text-sm">
        <Link
          to="/rules"
          className="font-semibold text-raspberry hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:text-raspberry-rose"
        >
          Read Competition Rules &amp; FAQ →
        </Link>
        <Link
          to="/register"
          className="font-semibold text-indigo-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-brand/40 dark:text-dark-primary"
        >
          Proceed to Team Registration →
        </Link>
      </div>
    </div>
  );
}
