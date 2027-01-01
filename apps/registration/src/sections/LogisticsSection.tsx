import {ist} from '../lib/schedule';
import { Link } from 'react-router-dom';
import { ArrowRight, BedDouble, MessageSquare, Utensils } from 'lucide-react';
import { useNavigationHelpers } from '../lib/navigation';
import type { EventConfig } from '../lib/types';

export function LogisticsSection({ config: _config }: { config?: EventConfig }) {
  const { handleRegisterClick } = useNavigationHelpers();

  return (
    <section
      id="logistics"
      className="relative z-20 border-t border-indigo-brand/15 bg-white/10 py-20 backdrop-blur-[2px] dark:border-white/10 dark:bg-[#090814]/20"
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
              Breakfast and lunch will be provided for teams at the finals starting {ist(_config?.finals_start_at)}.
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
            <Link
              to="/contact"
              className="inline-flex items-center gap-2 rounded-xl border border-white/60 bg-white/60 px-5 py-2.5 font-orbitron text-xs font-bold uppercase tracking-wider text-deep-violet backdrop-blur-md transition hover:border-raspberry hover:bg-raspberry/10 hover:text-raspberry focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:border-white/15 dark:bg-white/5 dark:text-dark-text dark:hover:border-raspberry-bright dark:hover:text-raspberry-rose"
            >
              <MessageSquare className="h-4 w-4 text-raspberry dark:text-raspberry-rose" />
              Contact Organizers
              <ArrowRight className="h-4 w-4" />
            </Link>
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
            onClick={handleRegisterClick}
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
