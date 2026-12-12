import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, CalendarDays, Compass, CreditCard, Terminal, Users } from 'lucide-react';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { MAX_PARTICIPANT_CAPACITY } from '../lib/constants';
import { useNavigationHelpers, type HomeSectionId } from '../lib/navigation';
import type { EventConfig, PublicRegistrationStats } from '../lib/types';

export const LIVE_STATS_THRESHOLD = 100;

function formatEventDate(value: string, options: Intl.DateTimeFormatOptions = {}) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'To be announced'
    : new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', ...options }).format(date);
}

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

  // Show live team/player counts when >= 100 while open, or immediately on auto-closure (deadline/capacity)
  const showLiveStats =
    showCounts &&
    stats !== null &&
    (registrationStatus === 'deadline_reached' ||
      registrationStatus === 'capacity_reached' ||
      totalParticipants >= LIVE_STATS_THRESHOLD);

  const statusLabel = isClosed ? 'CLOSED' : 'OPEN';
  const statusBadge = isClosed ? 'STATUS: CLOSED' : 'STATUS: OPEN';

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
      className="relative scroll-mt-24 overflow-hidden border-b border-indigo-brand/15 pb-16 pt-10 dark:border-white/10 sm:pb-24 sm:pt-14"
    >
      {/* Subtle Sakura / Cyber Ambient Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 h-[460px] w-[min(95vw,740px)] -translate-x-1/2 rounded-full blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(200,8,88,0.1) 0%, rgba(91,61,245,0.1) 45%, transparent 72%)',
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
              Test your cybersecurity skills in a 24-hour online Jeopardy CTF and compete for a place in the on-campus King of the Hill offline finals in January 2027.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                to="/register"
                onClick={handleRegisterClick}
                className="group inline-flex items-center gap-2.5 rounded-xl bg-indigo-brand px-7 py-3.5 font-orbitron text-sm font-bold uppercase tracking-wider text-white shadow-cyber-glow transition hover:-translate-y-0.5 hover:bg-raspberry hover:shadow-raspberry-glow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/50 dark:bg-indigo-brand dark:hover:bg-raspberry-bright dark:hover:shadow-raspberry-dark-glow"
              >
                {isClosed ? 'CLOSED' : 'Register Now'}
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

            <div className="mt-8 grid max-w-3xl grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Event information">
              {[
                { icon: CalendarDays, label: 'Qualifiers', value: `${formatEventDate(config.qualifiers_start_at)} – ${formatEventDate(config.qualifiers_end_at)}` },
                { icon: Terminal, label: 'Format', value: 'Online Jeopardy + offline KoTH' },
                { icon: CreditCard, label: 'Entry fee', value: `₹${config.fee_per_participant_inr || 250}/person` },
                { icon: Users, label: 'Team size', value: `${config.min_team_size || 1}–${config.max_team_size || 4} members` },
              ].map(({ icon: Icon, label, value }) => (
                <div key={label} className="rounded-xl border border-white/55 bg-white/65 px-3 py-3 backdrop-blur-md dark:border-white/10 dark:bg-[#11101B]/70">
                  <Icon className="h-4 w-4 text-raspberry dark:text-raspberry-rose" aria-hidden="true" />
                  <div className="mt-2 text-xs font-semibold uppercase tracking-wide text-deep-violet/65 dark:text-dark-lavender/75">{label}</div>
                  <div className="mt-0.5 text-sm font-semibold leading-snug text-deep-violet dark:text-dark-text">{value}</div>
                </div>
              ))}
            </div>
          </motion.div>

          {/* Registration Status HUD Card */}
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.8, delay: 0.15 }}
            className="lg:col-span-5"
          >
            <div className="glass-panel-elevated relative overflow-hidden rounded-2xl p-6 transition duration-300 hover:border-raspberry/45 hover:shadow-raspberry-glow dark:hover:border-raspberry-bright/50 dark:hover:shadow-raspberry-dark-glow">
              <div className="flex items-center justify-between gap-2 border-b border-indigo-brand/15 pb-3 dark:border-white/10">
                <div className="flex items-center gap-2 font-orbitron text-xs font-bold uppercase tracking-widest text-indigo-brand dark:text-dark-lavender">
                  <Terminal className="h-4 w-4 text-raspberry dark:text-raspberry-rose" />
                  Registration Information
                </div>
                <span
                  className={`rounded-lg border px-2.5 py-0.5 font-mono text-[11px] font-semibold backdrop-blur-sm ${
                    isClosed
                      ? 'border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300'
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
                      {registrationStatus === 'deadline_reached'
                        ? `Registration closed on ${formatEventDate(config.registration_closes_at)}.`
                        : registrationStatus === 'capacity_reached'
                          ? 'Registration closed: participant capacity reached.'
                          : `Registration is ${statusLabel.toLowerCase()} by the organizing team.`}
                    </div>
                  )}
                  <div className="mt-4 space-y-3 font-mono text-xs sm:text-sm">
                    <div className="flex justify-between rounded-xl border border-white/55 bg-white/45 px-3.5 py-2.5 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.04]">
                      <span className="text-deep-violet/75 dark:text-dark-lavender">Teams registered</span>
                      <span className="font-bold tabular-nums text-deep-violet dark:text-dark-text">
                        {totalTeams.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between rounded-xl border border-white/55 bg-white/45 px-3.5 py-2.5 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.04]">
                      <span className="text-deep-violet/75 dark:text-dark-lavender">Participants</span>
                      <span className="font-bold tabular-nums text-raspberry dark:text-raspberry-rose">
                        {totalParticipants.toLocaleString()} / {maxParticipants.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between rounded-xl border border-white/55 bg-white/45 px-3.5 py-2.5 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.04]">
                      <span className="text-deep-violet/75 dark:text-dark-lavender">Remaining seats</span>
                      <span className="font-semibold tabular-nums text-deep-violet dark:text-dark-text">
                        {isClosed ? '0 seats left' : `${remainingParticipants.toLocaleString()} seats left`}
                      </span>
                    </div>
                  </div>

                  {/* Capacity Progress Bar */}
                  <div className="mt-4">
                    <div className="flex justify-between font-mono text-xs text-deep-violet/70 dark:text-dark-lavender/80">
                      <span>Registration Capacity</span>
                      <span>{capacityPercent}%</span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-indigo-brand/15 dark:bg-white/10">
                      <div
                        className={`h-full rounded-full transition-[width] duration-500 ${
                          isClosed ? 'bg-rose-500' : 'bg-gradient-to-r from-indigo-brand to-raspberry'
                        }`}
                        style={{ width: `${capacityPercent}%` }}
                      />
                    </div>
                  </div>
                  {isClosed && (
                    <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold">
                      <Link to="/rules" className="rounded-lg border border-indigo-brand/25 bg-white/55 px-3 py-2 text-deep-violet hover:border-raspberry hover:text-raspberry dark:border-white/15 dark:bg-white/5 dark:text-dark-text">View rules</Link>
                      <Link to="/contact" className="rounded-lg border border-indigo-brand/25 bg-white/55 px-3 py-2 text-deep-violet hover:border-raspberry hover:text-raspberry dark:border-white/15 dark:bg-white/5 dark:text-dark-text">Contact organizers</Link>
                      {config.discord_invite_url && <a href={config.discord_invite_url} target="_blank" rel="noreferrer" className="rounded-lg border border-indigo-brand/25 bg-white/55 px-3 py-2 text-deep-violet hover:border-raspberry hover:text-raspberry dark:border-white/15 dark:bg-white/5 dark:text-dark-text">Join Discord</a>}
                    </div>
                  )}
                </>
              ) : (
                <div className="mt-5 space-y-3">
                  <div className="rounded-xl border border-white/55 bg-white/55 p-4 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.04]">
                    <p className="text-sm font-medium leading-relaxed text-deep-violet dark:text-dark-text">
                      {isClosed
                        ? registrationStatus === 'deadline_reached'
                          ? `Registration closed on ${formatEventDate(config.registration_closes_at)}.`
                          : registrationStatus === 'capacity_reached'
                            ? 'Registration is closed because participant capacity has been reached.'
                            : 'Registration is currently closed by the organizing team.'
                        : `Registration is open until ${formatEventDate(config.registration_closes_at)}. Teams can have ${config.min_team_size || 1}–${config.max_team_size || 4} members.`}
                    </p>
                  </div>
                  {showCounts && (
                    <div className="grid grid-cols-2 gap-3 font-mono text-xs">
                      <div className="rounded-xl border border-white/55 bg-white/45 px-3.5 py-2.5 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.04]">
                        <div className="text-xs text-deep-violet/70 dark:text-dark-lavender">Maximum capacity</div>
                        <div className="mt-0.5 font-bold text-deep-violet dark:text-dark-text">
                          {maxParticipants.toLocaleString()} participants
                        </div>
                      </div>
                      <div className="rounded-xl border border-white/55 bg-white/45 px-3.5 py-2.5 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.04]">
                        <div className="text-xs text-deep-violet/70 dark:text-dark-lavender">Team size</div>
                        <div className="mt-0.5 font-bold text-raspberry dark:text-raspberry-rose">
                          {config.min_team_size || 1}–{config.max_team_size || 4} members
                        </div>
                      </div>
                    </div>
                  )}
                  {isClosed && (
                    <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold">
                      <Link to="/rules" className="rounded-lg border border-indigo-brand/25 bg-white/55 px-3 py-2 text-deep-violet hover:border-raspberry hover:text-raspberry dark:border-white/15 dark:bg-white/5 dark:text-dark-text">View rules</Link>
                      <Link to="/contact" className="rounded-lg border border-indigo-brand/25 bg-white/55 px-3 py-2 text-deep-violet hover:border-raspberry hover:text-raspberry dark:border-white/15 dark:bg-white/5 dark:text-dark-text">Contact organizers</Link>
                      {config.discord_invite_url && <a href={config.discord_invite_url} target="_blank" rel="noreferrer" className="rounded-lg border border-indigo-brand/25 bg-white/55 px-3 py-2 text-deep-violet hover:border-raspberry hover:text-raspberry dark:border-white/15 dark:bg-white/5 dark:text-dark-text">Join Discord</a>}
                    </div>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        </div>

        {/* Institutional & Association Information */}
        <div className="mt-12 border-t border-indigo-brand/15 pt-8 dark:border-white/10">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-deep-violet/75 dark:text-dark-lavender/80">
            Hosted &amp; Organized in Association With
          </p>
          <div className="mt-4 grid gap-5 md:grid-cols-2">
            {/* Left: Sree Sakthi Engineering College */}
            <div className="glass-panel rounded-2xl p-6 transition hover:border-raspberry/40 dark:hover:border-raspberry-bright/45">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h4 className="font-orbitron text-base font-bold text-deep-violet dark:text-dark-text">
                  Sree Sakthi Engineering College
                </h4>
                <div className="inline-flex shrink-0 items-center rounded-xl border border-indigo-brand/15 bg-[#0d0b18]/90 px-3 py-1.5 backdrop-blur-sm dark:border-white/15 dark:bg-white/5">
                  <img
                    src="/college_logo.png"
                    alt="Sree Sakthi Engineering College"
                    className="h-9 w-auto max-w-[190px] object-contain"
                  />
                </div>
              </div>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-deep-violet/85 dark:text-dark-lavender/90">
                Sree Sakthi Engineering College promotes academic excellence through outcome-based education, experienced faculty, and advanced learning facilities. With opportunities in research, technical events, innovation, and industry collaboration, the institution empowers students to become skilled professionals and responsible citizens.
              </p>
            </div>

            {/* Right: EMTRON (space ready for future description) */}
            <div className="glass-panel flex flex-col rounded-2xl p-6 transition hover:border-raspberry/40 dark:hover:border-raspberry-bright/45">
              <div className="flex items-center justify-between gap-4">
                <h4 className="font-orbitron text-base font-bold text-deep-violet dark:text-dark-text">
                  EMTRON
                </h4>
                <img
                  src="/emtron_logo.png"
                  alt="EMTRON"
                  className="h-12 w-auto shrink-0 object-contain"
                />
              </div>
              <div className="mt-3 flex-1 min-h-[4.5rem]" aria-label="EMTRON description container" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
