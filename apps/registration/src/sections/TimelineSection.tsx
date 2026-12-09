import { useEffect, useState } from 'react';
import { Calendar, Clock, MapPin } from 'lucide-react';
import { TIMELINE_EVENTS } from '../lib/constants';
import type { EventConfig } from '../lib/types';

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

export function TimelineSection({ config }: { config: EventConfig }) {
  const [countdown, setCountdown] = useState<CountdownParts>(() =>
    getCountdown(config.registration_closes_at)
  );

  useEffect(() => {
    setCountdown(getCountdown(config.registration_closes_at));
    const timer = window.setInterval(() => {
      setCountdown(getCountdown(config.registration_closes_at));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [config.registration_closes_at]);

  const blocks = [
    { label: 'Days', value: countdown.days },
    { label: 'Hours', value: countdown.hours },
    { label: 'Minutes', value: countdown.minutes },
    { label: 'Seconds', value: countdown.seconds },
  ];

  return (
    <section
      id="timeline"
      className="relative z-20 scroll-mt-20 border-y border-indigo-brand/15 bg-pale-sky/30 py-20 dark:border-dark-primary/20 dark:bg-dark-secondary/45"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
          <div>
            <p className="font-orbitron text-xs font-bold uppercase tracking-[0.26em] text-raspberry dark:text-raspberry-rose">
              02 // January 2027 Schedule
            </p>
            <h2 className="mt-2 font-orbitron text-3xl font-extrabold text-deep-violet dark:text-dark-text sm:text-4xl">
              Event Timeline
            </h2>
            <p className="mt-2 text-sm text-deep-violet/80 dark:text-dark-lavender sm:text-base">
              All dates are in January 2027 (IST). Award ceremony venue:{' '}
              <strong className="text-raspberry dark:text-raspberry-rose">{config.award_venue}</strong>.
            </p>
          </div>

          {/* Registration Countdown */}
          <div className="glass-panel rounded-2xl p-5 transition hover:border-raspberry/45 hover:shadow-raspberry-glow dark:hover:border-raspberry-bright/45">
            <div className="flex items-center gap-2 font-orbitron text-xs font-bold uppercase tracking-widest text-raspberry dark:text-raspberry-rose">
              <Clock className="h-4 w-4" />
              {countdown.expired ? 'Registration Closed' : 'Registration Closes · Jan 5, 2027'}
            </div>
            <div className="mt-3 grid grid-cols-4 gap-2.5 sm:gap-3">
              {blocks.map((b) => (
                <div
                  key={b.label}
                  className="rounded-xl border border-indigo-brand/20 bg-white/85 px-3 py-2 text-center dark:border-dark-primary/30 dark:bg-dark-bg/85"
                >
                  <div className="font-orbitron text-xl font-black text-deep-violet dark:text-dark-text sm:text-2xl">
                    {String(b.value).padStart(2, '0')}
                  </div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-deep-violet/70 dark:text-dark-lavender">
                    {b.label}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Visual Event Timeline */}
        <div className="relative mt-12">
          <div
            aria-hidden="true"
            className="absolute bottom-4 left-5 top-4 hidden w-0.5 bg-gradient-to-b from-indigo-brand via-raspberry to-sakura-pink sm:block"
          />

          <div className="space-y-6">
            {TIMELINE_EVENTS.map((ev, index) => (
              <div key={ev.title} className="group relative sm:pl-14">
                <div
                  aria-hidden="true"
                  className="absolute left-3 top-6 hidden h-4 w-4 rounded-full border-2 border-white bg-indigo-brand shadow-cyber-glow transition group-hover:bg-raspberry group-hover:shadow-raspberry-glow dark:border-dark-bg dark:bg-raspberry-bright sm:block"
                />

                <div className="glass-panel rounded-2xl p-6 transition hover:border-raspberry/50 hover:shadow-raspberry-glow dark:hover:border-raspberry-bright/50 dark:hover:shadow-raspberry-dark-glow">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-raspberry/25 bg-raspberry/10 px-3 py-1 font-mono text-xs font-semibold text-raspberry dark:border-raspberry-bright/35 dark:bg-raspberry/20 dark:text-raspberry-rose">
                      <span>0{index + 1}</span>
                      <span>·</span>
                      <span>
                        {ev.title === 'Award ceremony'
                          ? `Venue: ${config.award_venue}`
                          : ev.badge}
                      </span>
                    </span>
                    <div className="flex items-center gap-2 font-orbitron text-xs font-bold text-deep-violet dark:text-dark-lavender">
                      <Calendar className="h-4 w-4 text-raspberry dark:text-raspberry-rose" />
                      {ev.timeLabel}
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
            ))}
          </div>

          <div className="mt-6 flex items-center gap-3 rounded-xl border border-raspberry/30 bg-white/85 px-5 py-3.5 text-sm font-medium text-deep-violet dark:border-raspberry-bright/35 dark:bg-dark-bg/85 dark:text-dark-text">
            <MapPin className="h-5 w-5 text-raspberry dark:text-raspberry-rose" />
            <span>
              Award ceremony venue: <strong className="text-raspberry dark:text-raspberry-rose">{config.award_venue}</strong> · January 23, 2027, 6 PM – 7 PM
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
