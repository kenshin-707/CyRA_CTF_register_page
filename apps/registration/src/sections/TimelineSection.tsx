import { labels, ist } from "../lib/schedule";
import { useEffect, useState } from "react";
import { AlertTriangle, Calendar, Clock, Loader2 } from "lucide-react";
import {
  formatTimelineEventTimeLabel,
  sortAndNormalizeTimelineEvents,
} from "../lib/constants";
import type { EventConfig } from "../lib/types";

interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  expired: boolean;
}

function getCountdown(targetIso: string): CountdownParts {
  const diff = Date.parse(targetIso) - Date.now();
  if (Number.isNaN(diff) || diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, expired: true };
  }
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const minutes = Math.floor((diff / (1000 * 60)) % 60);
  const seconds = Math.floor((diff / 1000) % 60);
  return { days, hours, minutes, seconds, expired: false };
}

export function TimelineSection({
  config,
  loading = false,
  error = null,
}: {
  config: EventConfig;
  loading?: boolean;
  error?: string | null;
}) {
  const [now, setNow] = useState(Date.now);
  const opens = config.registration_opens_at || "";
  const before = Date.parse(opens) > now;
  const target = before ? opens : config.registration_closes_at;
  const countdown = getCountdown(target);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const blocks = [
    { label: "Days", value: countdown.days },
    { label: "Hours", value: countdown.hours },
    { label: "Minutes", value: countdown.minutes },
    { label: "Seconds", value: countdown.seconds },
  ];

  const visibleEvents = sortAndNormalizeTimelineEvents(
    config.timeline_events,
  ).filter((ev) => ev.visible);

  return (
    <section
      id="timeline"
      className="relative z-20 scroll-mt-24 border-y border-indigo-brand/15 bg-white/10 py-20 backdrop-blur-[2px] dark:border-white/10 dark:bg-[#090814]/20"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
          <div>
            <p className="font-orbitron text-xs font-bold uppercase tracking-[0.26em] text-raspberry dark:text-raspberry-rose">
              02 // {labels(config).month} Schedule
            </p>
            <h2 className="mt-2 font-orbitron text-3xl font-extrabold text-deep-violet dark:text-dark-text sm:text-4xl">
              Event Timeline
            </h2>
            <p className="mt-2 text-sm text-deep-violet/80 dark:text-dark-lavender sm:text-base">
              All times in IST. Award ceremony venue:{" "}
              <strong className="text-raspberry dark:text-raspberry-rose">
                {config.award_venue}
              </strong>
              .
            </p>
          </div>

          {/* Registration Countdown */}
          <div className="glass-panel-elevated rounded-2xl p-5 transition hover:border-raspberry/45 hover:shadow-raspberry-glow dark:hover:border-raspberry-bright/45">
            <div className="flex items-center gap-2 font-orbitron text-xs font-bold uppercase tracking-widest text-raspberry dark:text-raspberry-rose">
              <Clock className="h-4 w-4" />
              {!target
                ? "Schedule pending"
                : (before
                    ? "Registration Opens"
                    : countdown.expired
                      ? "Registration Closed"
                      : "Registration Closes") +
                  " · " +
                  ist(target)}
            </div>
            <div className="mt-3 grid grid-cols-4 gap-2.5 sm:gap-3">
              {blocks.map((b) => (
                <div
                  key={b.label}
                  className="rounded-xl border border-white/60 bg-white/55 px-3 py-2 text-center backdrop-blur-sm dark:border-white/12 dark:bg-white/[0.05]"
                >
                  <div className="font-orbitron text-xl font-black text-deep-violet dark:text-dark-text sm:text-2xl">
                    {String(b.value).padStart(2, "0")}
                  </div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-deep-violet/70 dark:text-dark-lavender">
                    {b.label}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {error && (
          <div className="glass-panel mt-6 flex items-center gap-2.5 rounded-xl border-amber-500/35 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              Event settings are temporarily unavailable. Check the schedule
              again before registering.
            </span>
          </div>
        )}

        {/* Aligned Visual Event Timeline (Mobile & Desktop) */}
        <div className="mt-12">
          {loading ? (
            <div className="glass-panel flex items-center justify-center gap-2.5 rounded-2xl py-12 text-sm text-deep-violet/80 dark:text-dark-lavender">
              <Loader2 className="h-4 w-4 animate-spin text-raspberry dark:text-raspberry-rose" />
              <span>Loading event timeline...</span>
            </div>
          ) : visibleEvents.length === 0 ? (
            <div className="glass-panel rounded-2xl p-6 text-center text-sm text-deep-violet/75 dark:text-dark-lavender">
              Timeline milestones will be announced shortly.
            </div>
          ) : (
            <div>
              {visibleEvents.map((ev, index) => {
                const isFirst = index === 0;
                const isLast = index === visibleEvents.length - 1;
                return (
                  <div
                    key={ev.key}
                    className="group flex items-stretch gap-3.5 sm:gap-5"
                  >
                    {/* Vertical Connecting Rail & Marker — starts at marker 1 and ends at final marker */}
                    <div
                      className="flex w-5 shrink-0 flex-col items-center"
                      aria-hidden="true"
                    >
                      <div
                        className={`h-7 w-0.5 ${
                          isFirst
                            ? "bg-transparent"
                            : "bg-gradient-to-b from-indigo-brand/65 to-raspberry/80 dark:from-dark-primary/65 dark:to-raspberry-bright/80"
                        }`}
                      />
                      <div className="relative z-10 h-4 w-4 shrink-0 rounded-full border-2 border-white bg-indigo-brand shadow-cyber-glow transition group-hover:scale-110 group-hover:bg-raspberry group-hover:shadow-raspberry-glow dark:border-[#090814] dark:bg-raspberry-bright" />
                      <div
                        className={`w-0.5 flex-1 ${
                          isLast
                            ? "bg-transparent"
                            : "bg-gradient-to-b from-raspberry/80 via-indigo-brand/65 to-sakura-pink/80 dark:from-raspberry-bright/80 dark:via-dark-primary/65 dark:to-sakura-pink/80"
                        }`}
                      />
                    </div>

                    <div className={`min-w-0 flex-1 ${isLast ? "" : "pb-6"}`}>
                      <div className="glass-panel rounded-2xl p-5 transition hover:border-raspberry/50 hover:shadow-raspberry-glow dark:hover:border-raspberry-bright/50 dark:hover:shadow-raspberry-dark-glow sm:p-6">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-raspberry/25 bg-raspberry/10 px-3 py-1 font-mono text-xs font-semibold text-raspberry backdrop-blur-sm dark:border-raspberry-bright/35 dark:bg-raspberry/20 dark:text-raspberry-rose">
                            <span>{String(index + 1).padStart(2, "0")}</span>
                            <span>·</span>
                            <span>
                              {ev.key === "award_ceremony"
                                ? `Venue: ${config.award_venue}`
                                : ev.badge || ev.title}
                            </span>
                          </span>
                          <div className="flex items-center gap-2 font-orbitron text-xs font-bold text-deep-violet dark:text-dark-lavender">
                            <Calendar className="h-4 w-4 shrink-0 text-raspberry dark:text-raspberry-rose" />
                            <span>{formatTimelineEventTimeLabel(ev)}</span>
                          </div>
                        </div>

                        <h3 className="mt-3 font-orbitron text-xl font-bold text-deep-violet dark:text-dark-text">
                          {ev.title}
                        </h3>
                        <p className="mt-1.5 text-sm leading-relaxed text-deep-violet/80 dark:text-dark-lavender">
                          {ev.description}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
