import { Link } from 'react-router-dom';
import { Mail, Phone } from 'lucide-react';
import { ORGANIZER_CONTACT_EMAIL, ORGANIZER_CONTACT_PHONE } from '../lib/constants';
import type { EventConfig } from '../lib/types';

export function Footer({ config }: { config?: EventConfig }) {
  const contactEmail = config?.contact_email?.trim() || ORGANIZER_CONTACT_EMAIL;
  const contactPhone = config?.contact_phone?.trim() || ORGANIZER_CONTACT_PHONE;

  return (
    <footer className="relative z-20 border-t border-indigo-brand/15 bg-pale-sky/40 py-10 dark:border-dark-primary/20 dark:bg-dark-secondary/70">
      <div className="mx-auto flex max-w-7xl flex-col justify-between gap-6 px-4 sm:px-6 md:flex-row md:items-center lg:px-8">
        <div>
          <div className="font-orbitron text-lg font-bold text-deep-violet dark:text-dark-text">
            CyRA CTF 1.0 — 2027
          </div>
          <p className="mt-1 text-sm text-deep-violet/80 dark:text-dark-lavender">
            Conducted by the CyRA Community, Department of Cyber Security and AI &amp; ML, Sree Sakthi Engineering College.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-4 text-xs font-medium text-deep-violet/85 dark:text-dark-lavender">
            <a
              href={`mailto:${contactEmail}`}
              className="inline-flex items-center gap-1.5 transition hover:text-raspberry dark:hover:text-raspberry-rose"
            >
              <Mail className="h-3.5 w-3.5 text-raspberry dark:text-raspberry-rose" />
              {contactEmail}
            </a>
            {contactPhone && (
              <a
                href={`tel:${contactPhone.replace(/\s+/g, '')}`}
                className="inline-flex items-center gap-1.5 transition hover:text-raspberry dark:hover:text-raspberry-rose"
              >
                <Phone className="h-3.5 w-3.5 text-raspberry dark:text-raspberry-rose" />
                {contactPhone}
              </a>
            )}
          </div>
          <p className="mt-2 font-orbitron text-xs font-bold uppercase tracking-[0.22em] text-raspberry dark:text-raspberry-rose">
            ENTER. EXPLOIT. CONQUER.
          </p>
        </div>

        <div className="flex flex-wrap gap-4 text-sm font-medium text-deep-violet/80 dark:text-dark-lavender">
          <Link to="/" className="transition hover:text-raspberry dark:hover:text-raspberry-rose">Home</Link>
          <a href="/#about" className="transition hover:text-raspberry dark:hover:text-raspberry-rose">About</a>
          <a href="/#timeline" className="transition hover:text-raspberry dark:hover:text-raspberry-rose">Timeline</a>
          <a href="/#prizes" className="transition hover:text-raspberry dark:hover:text-raspberry-rose">Prizes</a>
          <Link to="/register" className="font-semibold text-raspberry hover:underline dark:text-raspberry-rose">Register</Link>
        </div>
      </div>
    </footer>
  );
}
