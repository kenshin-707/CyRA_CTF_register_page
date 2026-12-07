import { Link } from 'react-router-dom';
import { BedDouble, Utensils, ArrowRight, Mail, Phone } from 'lucide-react';
import { ORGANIZER_CONTACT_EMAIL, ORGANIZER_CONTACT_PHONE } from '../lib/constants';
import type { EventConfig } from '../lib/types';

export function LogisticsSection({ config }: { config?: EventConfig }) {
  const contactEmail = config?.contact_email?.trim() || ORGANIZER_CONTACT_EMAIL;
  const contactPhone = config?.contact_phone?.trim() || ORGANIZER_CONTACT_PHONE;

  return (
    <section
      id="logistics"
      className="relative z-20 border-t border-indigo-brand/15 bg-pale-sky/25 py-20 dark:border-dark-primary/20 dark:bg-dark-secondary/40"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-8 md:grid-cols-2">
          {/* Accommodation */}
          <div className="glass-panel rounded-2xl p-8 transition hover:border-raspberry/45 hover:shadow-raspberry-glow dark:hover:border-raspberry-bright/45">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-brand/15 text-indigo-brand dark:bg-dark-primary/20 dark:text-dark-primary">
              <BedDouble className="h-6 w-6" />
            </div>
            <p className="mt-5 font-orbitron text-xs font-bold uppercase tracking-[0.22em] text-raspberry dark:text-raspberry-rose">
              04 // Accommodation
            </p>
            <h3 className="mt-2 font-orbitron text-2xl font-bold text-deep-violet dark:text-dark-text">
              Accommodation
            </h3>
            <p className="mt-3 text-base leading-relaxed text-deep-violet/85 dark:text-dark-lavender">
              Accommodation will be arranged for teams participating in the offline finals.
            </p>
          </div>

          {/* Food */}
          <div className="glass-panel rounded-2xl p-8 transition hover:border-raspberry/45 hover:shadow-raspberry-glow dark:hover:border-raspberry-bright/45">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-raspberry/15 text-raspberry dark:bg-raspberry/25 dark:text-raspberry-rose">
              <Utensils className="h-6 w-6" />
            </div>
            <p className="mt-5 font-orbitron text-xs font-bold uppercase tracking-[0.22em] text-raspberry dark:text-raspberry-rose">
              05 // Food
            </p>
            <h3 className="mt-2 font-orbitron text-2xl font-bold text-deep-violet dark:text-dark-text">
              Food
            </h3>
            <p className="mt-3 text-base leading-relaxed text-deep-violet/85 dark:text-dark-lavender">
              Breakfast and lunch will be provided for teams on January 23.
            </p>
          </div>
        </div>

        {/* Organizer Contact Card */}
        <div className="mt-8 glass-panel flex flex-col justify-between gap-4 rounded-2xl p-6 sm:flex-row sm:items-center">
          <div>
            <p className="font-orbitron text-xs font-bold uppercase tracking-[0.22em] text-raspberry dark:text-raspberry-rose">
              06 // Organizer Contact
            </p>
            <h3 className="mt-1 font-orbitron text-xl font-bold text-deep-violet dark:text-dark-text">
              Need registration or technical help?
            </h3>
            <p className="mt-1 text-sm text-deep-violet/80 dark:text-dark-lavender">
              Reach out to the CyRA Organizing Team for registration queries or technical assistance.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm font-semibold">
            <a
              href={`mailto:${contactEmail}`}
              className="inline-flex items-center gap-2 rounded-xl border border-indigo-brand/25 bg-white/80 px-4 py-2.5 text-deep-violet transition hover:border-raspberry hover:text-raspberry dark:border-dark-primary/30 dark:bg-dark-bg/80 dark:text-dark-text dark:hover:border-raspberry-bright dark:hover:text-raspberry-rose"
            >
              <Mail className="h-4 w-4 text-raspberry dark:text-raspberry-rose" />
              {contactEmail}
            </a>
            {contactPhone && (
              <a
                href={`tel:${contactPhone.replace(/\s+/g, '')}`}
                className="inline-flex items-center gap-2 rounded-xl border border-indigo-brand/25 bg-white/80 px-4 py-2.5 text-deep-violet transition hover:border-raspberry hover:text-raspberry dark:border-dark-primary/30 dark:bg-dark-bg/80 dark:text-dark-text dark:hover:border-raspberry-bright dark:hover:text-raspberry-rose"
              >
                <Phone className="h-4 w-4 text-raspberry dark:text-raspberry-rose" />
                {contactPhone}
              </a>
            )}
          </div>
        </div>

        {/* Final Call to Action */}
        <div className="mt-12 flex flex-col items-start justify-between gap-6 rounded-2xl border border-raspberry/35 bg-gradient-to-r from-indigo-brand via-deep-violet to-raspberry p-8 text-white shadow-raspberry-glow dark:border-raspberry-bright/40 dark:from-[#1f1646] dark:via-[#2c123c] dark:to-[#6d0b3a] md:flex-row md:items-center">
          <div>
            <div className="font-orbitron text-xs uppercase tracking-[0.28em] text-sakura-light dark:text-sakura-pink">
              CyRA CTF 1.0 · Enter. Exploit. Conquer.
            </div>
            <h3 className="mt-2 font-orbitron text-2xl font-extrabold sm:text-3xl">
              Ready to enter the battlefield of Sakura?
            </h3>
          </div>
          <Link
            to="/register"
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-white px-6 py-3.5 font-orbitron text-sm font-bold uppercase tracking-wider text-deep-violet transition hover:bg-sakura-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 dark:bg-raspberry-bright dark:text-white dark:hover:bg-sakura-pink dark:hover:text-dark-bg"
          >
            Start Registration
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}
