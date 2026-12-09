import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Compass, Terminal } from 'lucide-react';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { MAX_PARTICIPANT_CAPACITY } from '../lib/constants';
import { useNavigationHelpers, type HomeSectionId } from '../lib/navigation';
import type { EventConfig, PublicRegistrationStats } from '../lib/types';

export const LIVE_STATS_THRESHOLD = 100;

export interface HeroRegistrationSummary {
  registrationStatus: 'open' | 'manual_closed' | 'deadline_reached' | 'capacity_reached';
  statusLabel: string;
  showCounts: boolean;
  showLiveStats: boolean;
  totalTeams: number;
  totalParticipants: number;
  maxParticipants: number;
  remainingParticipants: number;
  capacityPercent: number;
  isClosed: boolean;
  statusBadge: string;
}

export function getHeroRegistrationSummary(
  config: EventConfig,
  stats: PublicRegistrationStats | null
): HeroRegistrationSummary {
  const maxParticipants = stats?.max_participants ?? MAX_PARTICIPANT_CAPACITY;
  const totalTeams = stats?.total_teams ?? 0;
  const totalParticipants = stats?.total_participants ?? 0;
  const remainingParticipants = Math.max(
    0,
    stats?.remaining_participants ?? maxParticipants - totalParticipants
  );

  // Derive centralized status when stats loaded, fallback safely to config in offline preview
  let registrationStatus: 'open' | 'manual_closed' | 'deadline_reached' | 'capacity_reached' =
    stats?.registration_status ?? 'open';
  if (!stats) {
    const deadlineMs = Date.parse(config.registration_closes_at);
    const isDeadlinePassed = Number.isFinite(deadlineMs) && Date.now() > deadlineMs;
    if (!config.registration_open || config.closure_reason === 'manual_closed') {
      registrationStatus = 'manual_closed';
    } else if (isDeadlinePassed) {
      registrationStatus = 'deadline_reached';
    }
  }

  const showCounts =
    registrationStatus !== 'manual_closed' && (stats?.show_counts ?? true);
  const isClosed = registrationStatus !== 'open';
  const capacityReached = registrationStatus === 'capacity_reached';
  const finalTeamGraceActive =
    registrationStatus === 'open' &&
    stats !== null &&
    (Boolean(stats.final_team_grace_active) ||
      (totalParticipants >= maxParticipants - 3 && totalParticipants < maxParticipants));

  // Show live team/player counts when >= 100 while open, or immediately on auto-closure (deadline/capacity)
  const showLiveStats =
    showCounts &&
    stats !== null &&
    (registrationStatus === 'deadline_reached' ||
      registrationStatus === 'capacity_reached' ||
      totalParticipants >= LIVE_STATS_THRESHOLD);

  const statusLabel =
    stats?.status_label ??
    (registrationStatus === 'manual_closed'
      ? 'Registration Closed'
      : registrationStatus === 'deadline_reached'
        ? 'Registration Closed – Deadline Reached'
        : registrationStatus === 'capacity_reached'
          ? 'Registration Closed – Capacity Reached'
          : 'Registration Open');

  const statusBadge =
    registrationStatus === 'manual_closed'
      ? 'STATUS: CLOSED'
      : registrationStatus === 'deadline_reached'
        ? 'STATUS: DEADLINE REACHED'
        : capacityReached
          ? 'STATUS: FULL (2,000+ CAP)'
          : finalTeamGraceActive
            ? 'STATUS: FINAL TEAM SLOT'
            : 'STATUS: ENLISTING';

  const capacityPercent = showCounts
    ? Math.min(100, Math.round((totalParticipants / maxParticipants) * 100))
    : 0;

  return {
    registrationStatus,
    statusLabel,
    showCounts,
    showLiveStats,
    totalTeams,
    totalParticipants,
    maxParticipants,
    remainingParticipants,
    capacityPercent,
    isClosed,
    statusBadge,
  };
}

export function HeroSection({
  config,
  stats,
  onSectionSelected,
}: {
  config: EventConfig;
  stats: PublicRegistrationStats | null;
  onSectionSelected?: (sectionId: HomeSectionId) => void;
}) {
  const reducedMotion = useReducedMotion();
  const { handleRegisterClick, handleSectionClick } = useNavigationHelpers(onSectionSelected);

  const {
    registrationStatus,
    statusLabel,
    showCounts,
    showLiveStats,
    totalTeams,
    totalParticipants,
    maxParticipants,
    remainingParticipants,
    capacityPercent,
    isClosed,
    statusBadge,
  } = getHeroRegistrationSummary(config, stats);

  return (
    <section
      id="Home"
      className="relative scroll-mt-20 overflow-hidden border-b border-indigo-brand/15 pb-20 pt-14 dark:border-dark-primary/20 sm:pb-28 sm:pt-20"
    >
      {/* Cyber Grid Backdrop */}
      <div aria-hidden="true" className="cyber-grid-bg pointer-events-none absolute inset-0 opacity-75" />

      {/* Radial Sakura / Raspberry / Cyber Illumination */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 h-[520px] w-[min(95vw,780px)] -translate-x-1/2 rounded-full blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(200,8,88,0.12) 0%, rgba(91,61,245,0.12) 45%, transparent 72%)',
        }}
      />

      <div className="relative z-20 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid items-center gap-12 lg:grid-cols-12">
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7 }}
            className="lg:col-span-7"
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-raspberry/35 bg-raspberry/10 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.24em] text-raspberry dark:border-raspberry-bright/45 dark:bg-raspberry/20 dark:text-raspberry-rose">
              <span className="h-2 w-2 rounded-full bg-raspberry dark:bg-raspberry-rose" />
              THE CYRA COMMUNITY PRESENTS
            </div>

            <h1 className="mt-6 font-orbitron text-4xl font-black tracking-tight text-deep-violet dark:text-dark-text sm:text-6xl lg:text-7xl">
              CyRA{' '}
              <span className="bg-gradient-to-r from-indigo-brand via-[#94226E] to-raspberry bg-clip-text text-transparent dark:from-dark-primary dark:via-[#C8438C] dark:to-raspberry-bright">
                CTF 1.0
              </span>
            </h1>

            <h3 className="mt-4 font-jp text-xl font-semibold tracking-wide text-deep-violet/90 dark:text-dark-lavender sm:text-2xl">
              The Battlefield of Sakura Awaits
            </h3>

            <p className="mt-5 max-w-2xl text-base leading-relaxed text-deep-violet/80 dark:text-dark-lavender/90 sm:text-lg">
              Test your cybersecurity expertise, solve challenging technical security problems, and compete alongside talented teams in an intense battle of skills and strategy. Battle through 24-hour online Jeopardy-style CTF qualifiers to earn your spot in the on-campus King of the Hill offline final in January 2027.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                to="/register"
                onClick={handleRegisterClick}
                className="group inline-flex items-center gap-2.5 rounded-xl bg-indigo-brand px-7 py-3.5 font-orbitron text-sm font-bold uppercase tracking-wider text-white shadow-cyber-glow transition hover:-translate-y-0.5 hover:bg-raspberry hover:shadow-raspberry-glow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/50 dark:bg-indigo-brand dark:hover:bg-raspberry-bright dark:hover:shadow-raspberry-dark-glow"
              >
                {isClosed ? 'Registration Closed' : 'Register Now'}
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Link>

              <a
                href="/#about"
                onClick={(e) => handleSectionClick(e, 'about')}
                className="inline-flex items-center gap-2.5 rounded-xl border border-indigo-brand/35 bg-white/85 px-6 py-3.5 font-orbitron text-sm font-bold uppercase tracking-wider text-deep-violet backdrop-blur transition hover:border-raspberry hover:bg-raspberry/10 hover:text-raspberry focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:border-dark-primary/40 dark:bg-dark-secondary/80 dark:text-dark-text dark:hover:border-raspberry-bright dark:hover:bg-raspberry/15 dark:hover:text-raspberry-rose"
              >
                <Compass className="h-4 w-4" />
                Explore Competition
              </a>
            </div>

            {/* Institutional & Association Branding */}
            <div className="mt-8">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-deep-violet/70 dark:text-dark-lavender/80">
                Hosted &amp; Organized in Association With
              </p>
              <div className="mt-3 inline-flex flex-wrap items-center gap-5 rounded-2xl border border-indigo-brand/20 bg-[#0d0b18]/90 px-4 py-2.5 backdrop-blur-md dark:border-white/15 dark:bg-white/5">
                <img
                  src="/college_logo.png"
                  alt="Sree Sakthi Engineering College"
                  className="h-10 w-auto max-w-[230px] object-contain sm:h-12 sm:max-w-[280px]"
                />
                <span
                  aria-hidden="true"
                  className="hidden h-8 w-px bg-white/20 sm:block"
                />
                <img
                  src="/emtron_logo.png"
                  alt="Emtron — Emerging Technologies Research & Operation"
                  className="h-10 w-auto object-contain sm:h-12"
                />
              </div>
            </div>
          </motion.div>

          {/* Registration Status HUD Card */}
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.8, delay: 0.15 }}
            className="lg:col-span-5"
          >
            <div className="glass-panel relative overflow-hidden rounded-2xl p-6 shadow-sakura-glow transition duration-300 hover:border-raspberry/45 hover:shadow-raspberry-glow dark:hover:border-raspberry-bright/50 dark:hover:shadow-raspberry-dark-glow">
              <div className="flex items-center justify-between gap-2 border-b border-indigo-brand/15 pb-3 dark:border-dark-primary/25">
                <div className="flex items-center gap-2 font-orbitron text-xs font-bold uppercase tracking-widest text-indigo-brand dark:text-dark-lavender">
                  <Terminal className="h-4 w-4 text-raspberry dark:text-raspberry-rose" />
                  LIVE_REGISTRATION // 2027
                </div>
                <span
                  className={`rounded border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                    isClosed
                      ? 'border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-300'
                      : 'border-raspberry/35 bg-raspberry/10 text-raspberry dark:border-raspberry-bright/45 dark:bg-raspberry/20 dark:text-raspberry-rose'
                  }`}
                >
                  {statusBadge}
                </span>
              </div>

              {showLiveStats ? (
                <>
                  {isClosed && (
                    <div className="mt-4 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-200">
                      {statusLabel}
                    </div>
                  )}
                  <div className="mt-4 space-y-3 font-mono text-xs sm:text-sm">
                    <div className="flex justify-between rounded-lg bg-pale-sky/55 px-3.5 py-2.5 dark:bg-dark-bg/70">
                      <span className="text-deep-violet/75 dark:text-dark-lavender">TEAMS_REGISTERED</span>
                      <span className="font-bold tabular-nums text-deep-violet dark:text-dark-text">
                        {totalTeams.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between rounded-lg bg-pale-sky/55 px-3.5 py-2.5 dark:bg-dark-bg/70">
                      <span className="text-deep-violet/75 dark:text-dark-lavender">PARTICIPANTS</span>
                      <span className="font-bold tabular-nums text-raspberry dark:text-raspberry-rose">
                        {totalParticipants.toLocaleString()} / {maxParticipants.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between rounded-lg bg-pale-sky/55 px-3.5 py-2.5 dark:bg-dark-bg/70">
                      <span className="text-deep-violet/75 dark:text-dark-lavender">REMAINING_SEATS</span>
                      <span className="font-semibold tabular-nums text-deep-violet dark:text-dark-text">
                        {isClosed ? '0 seats left' : `${remainingParticipants.toLocaleString()} seats left`}
                      </span>
                    </div>
                  </div>

                  {/* Capacity Progress Bar */}
                  <div className="mt-4">
                    <div className="flex justify-between font-mono text-[11px] text-deep-violet/70 dark:text-dark-lavender/80">
                      <span>CAPACITY_UTILIZATION</span>
                      <span>{capacityPercent}%</span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-indigo-brand/15 dark:bg-dark-bg">
                      <div
                        className={`h-full rounded-full transition-[width] duration-500 ${
                          isClosed ? 'bg-rose-500' : 'bg-gradient-to-r from-indigo-brand to-raspberry'
                        }`}
                        style={{ width: `${capacityPercent}%` }}
                      />
                    </div>
                  </div>
                </>
              ) : (
                <div className="mt-5 space-y-3">
                  <div className="rounded-xl border border-indigo-brand/20 bg-pale-sky/55 p-4 dark:border-dark-primary/25 dark:bg-dark-bg/70">
                    <p className="text-sm font-medium leading-relaxed text-deep-violet dark:text-dark-text">
                      {registrationStatus === 'manual_closed' || !showCounts
                        ? 'Registration Closed'
                        : isClosed
                          ? statusLabel
                          : `Registration is open for up to ${maxParticipants.toLocaleString()} participants. Teams can have ${config.min_team_size || 1}–${config.max_team_size || 4} members.`}
                    </p>
                  </div>
                  {showCounts && (
                    <div className="grid grid-cols-2 gap-3 font-mono text-xs">
                      <div className="rounded-lg bg-pale-sky/55 px-3.5 py-2.5 dark:bg-dark-bg/70">
                        <div className="text-[11px] text-deep-violet/70 dark:text-dark-lavender">MAX_CAPACITY</div>
                        <div className="mt-0.5 font-bold text-deep-violet dark:text-dark-text">
                          {maxParticipants.toLocaleString()} participants
                        </div>
                      </div>
                      <div className="rounded-lg bg-pale-sky/55 px-3.5 py-2.5 dark:bg-dark-bg/70">
                        <div className="text-[11px] text-deep-violet/70 dark:text-dark-lavender">TEAM_SIZE</div>
                        <div className="mt-0.5 font-bold text-raspberry dark:text-raspberry-rose">
                          {config.min_team_size || 1}–{config.max_team_size || 4} members
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
