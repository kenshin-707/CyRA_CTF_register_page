import { Crown, Flame, Medal, Sparkles, Trophy } from 'lucide-react';

interface PodiumSpot {
  rank: '01' | '02' | '03';
  place: string;
  amount: string;
  subtitle: string;
  icon: typeof Crown;
  featured: boolean;
  orderClass: string;
  pedestalHeightClass: string;
  pedestalSurfaceClass: string;
  badgeClass: string;
  iconBoxClass: string;
  rankTextClass: string;
}

const PODIUM_SPOTS: PodiumSpot[] = [
  {
    rank: '02',
    place: 'Second place',
    amount: '₹60,000',
    subtitle: 'First Runner-Up',
    icon: Trophy,
    featured: false,
    orderClass: 'order-2 md:order-1',
    pedestalHeightClass: 'h-14 md:h-24',
    pedestalSurfaceClass:
      'border-indigo-brand/30 bg-gradient-to-b from-pale-sky/90 to-indigo-brand/15 dark:border-dark-primary/35 dark:from-dark-secondary/95 dark:to-dark-primary/15',
    badgeClass:
      'border-indigo-brand/30 bg-pale-sky/80 text-indigo-brand dark:border-dark-primary/40 dark:bg-dark-primary/15 dark:text-dark-lavender',
    iconBoxClass: 'bg-gradient-to-br from-indigo-brand to-deep-violet text-white',
    rankTextClass: 'text-indigo-brand/45 dark:text-dark-lavender/45',
  },
  {
    rank: '01',
    place: 'First place',
    amount: '₹1,00,000',
    subtitle: 'Grand Champions · CyRA CTF 1.0',
    icon: Crown,
    featured: true,
    orderClass: 'order-1 md:order-2',
    pedestalHeightClass: 'h-16 md:h-36',
    pedestalSurfaceClass:
      'border-raspberry/45 bg-gradient-to-b from-sakura-light/45 via-raspberry/15 to-indigo-brand/15 dark:border-raspberry-bright/50 dark:from-raspberry-bright/25 dark:via-dark-secondary/95 dark:to-dark-primary/20',
    badgeClass:
      'border-raspberry/35 bg-raspberry/10 text-raspberry dark:border-raspberry-bright/45 dark:bg-raspberry-bright/20 dark:text-sakura-pink',
    iconBoxClass: 'bg-gradient-to-br from-amber-400 via-raspberry-bright to-indigo-brand text-white',
    rankTextClass: 'text-raspberry/50 dark:text-sakura-pink/55',
  },
  {
    rank: '03',
    place: 'Third place',
    amount: '₹40,000',
    subtitle: 'Second Runner-Up',
    icon: Medal,
    featured: false,
    orderClass: 'order-3 md:order-3',
    pedestalHeightClass: 'h-12 md:h-16',
    pedestalSurfaceClass:
      'border-raspberry/25 bg-gradient-to-b from-sakura-light/35 to-pale-sky/40 dark:border-sakura-pink/25 dark:from-dark-secondary/90 dark:to-raspberry/10',
    badgeClass:
      'border-raspberry/25 bg-sakura-light/35 text-raspberry dark:border-sakura-pink/30 dark:bg-sakura-pink/15 dark:text-sakura-pink',
    iconBoxClass: 'bg-gradient-to-br from-raspberry to-sakura-light text-white',
    rankTextClass: 'text-raspberry/40 dark:text-sakura-pink/40',
  },
];

const SPECIAL_PRIZE = {
  place: 'Special prizes',
  amount: 'To be announced',
  subtitle: 'Internal Awards, First Bloods & Category Honors',
  icon: Sparkles,
};

export function PrizesSection() {
  const SpecialIcon = SPECIAL_PRIZE.icon;

  return (
    <section id="prizes" className="relative z-20 scroll-mt-20 py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="text-center">
          <p className="font-orbitron text-xs font-bold uppercase tracking-[0.26em] text-raspberry dark:text-raspberry-rose">
            03 // Bounty &amp; Honors
          </p>
          <h2 className="mt-2 font-orbitron text-3xl font-extrabold text-deep-violet dark:text-dark-text sm:text-4xl">
            Prizes
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-deep-violet/80 dark:text-dark-lavender sm:text-base">
            Compete for cash bounties, certificates, and dedicated internal &amp; special awards at the Seminar Hall.
          </p>
        </div>

        {/* Classic 3-Tier Podium: 2nd (Left) — 1st (Center, Tallest) — 3rd (Right) */}
        <div className="mt-14 grid grid-cols-1 gap-6 md:grid-cols-3 md:items-end md:gap-5">
          {PODIUM_SPOTS.map((spot) => {
            const Icon = spot.icon;
            return (
              <div key={spot.rank} className={`flex flex-col ${spot.orderClass}`}>
                {/* Prize Card resting on top of the pedestal */}
                <div
                  className={`glass-panel relative overflow-hidden rounded-t-2xl p-6 text-center transition duration-300 hover:-translate-y-1 hover:border-raspberry/55 hover:shadow-raspberry-glow dark:hover:border-raspberry-bright/60 dark:hover:shadow-raspberry-dark-glow ${
                    spot.featured
                      ? 'border-raspberry/55 shadow-raspberry-glow dark:border-raspberry-bright/60 dark:shadow-raspberry-dark-glow md:pb-8 md:pt-7'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 font-orbitron text-[11px] font-bold uppercase tracking-widest ${spot.badgeClass}`}
                    >
                      #{spot.rank}
                    </span>
                    {spot.featured && (
                      <span className="font-orbitron text-[10px] font-bold uppercase tracking-[0.2em] text-raspberry dark:text-sakura-pink">
                        Champion
                      </span>
                    )}
                  </div>

                  <div className="mt-4 flex justify-center">
                    <div
                      className={`flex items-center justify-center rounded-2xl shadow-md ${spot.iconBoxClass} ${
                        spot.featured ? 'h-16 w-16' : 'h-12 w-12'
                      }`}
                    >
                      <Icon className={spot.featured ? 'h-8 w-8' : 'h-6 w-6'} />
                    </div>
                  </div>

                  <div className="mt-4 font-orbitron text-xs font-bold uppercase tracking-widest text-raspberry dark:text-raspberry-rose">
                    {spot.place}
                  </div>
                  <div
                    className={`mt-1.5 font-orbitron font-black text-deep-violet dark:text-dark-text ${
                      spot.featured ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl'
                    }`}
                  >
                    {spot.amount}
                  </div>
                  <div className="mt-1 text-xs font-medium tracking-wide text-deep-violet/65 dark:text-dark-lavender/75">
                    + Certificate
                  </div>
                  <p className="mt-2 text-sm text-deep-violet/75 dark:text-dark-lavender">
                    {spot.subtitle}
                  </p>
                </div>

                {/* Stepped Podium Pedestal */}
                <div
                  aria-hidden="true"
                  className={`relative flex items-center justify-center rounded-b-xl border-x border-b backdrop-blur-md ${spot.pedestalHeightClass} ${spot.pedestalSurfaceClass}`}
                >
                  <span
                    className={`font-orbitron text-3xl font-black tracking-widest md:text-4xl ${spot.rankTextClass}`}
                  >
                    {spot.rank}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Podium Stage Floor Rule */}
        <div
          aria-hidden="true"
          className="hidden h-1.5 w-full rounded-full bg-gradient-to-r from-indigo-brand/20 via-raspberry/45 to-indigo-brand/20 dark:from-dark-primary/25 dark:via-raspberry-bright/50 dark:to-dark-primary/25 md:block"
        />

        {/* Visually Distinct Non-Cash Special Recognition & Additional Awards */}
        <div className="mt-8 grid gap-6 md:grid-cols-2">
          <div className="relative overflow-hidden rounded-2xl border border-amber-500/45 bg-gradient-to-br from-amber-500/10 via-white/80 to-raspberry/10 p-6 shadow-sm backdrop-blur-md transition hover:border-amber-500/70 dark:border-amber-400/40 dark:from-amber-500/15 dark:via-dark-secondary/85 dark:to-raspberry/15">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-raspberry text-white shadow-sm">
                <Flame className="h-6 w-6" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-orbitron text-xs font-bold uppercase tracking-widest text-amber-700 dark:text-amber-300">
                    First Blood God
                  </span>
                  <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-800 dark:border-amber-400/40 dark:text-amber-200">
                    Special Recognition · Non-Cash
                  </span>
                </div>
                <div className="mt-1.5 font-orbitron text-lg font-extrabold text-deep-violet dark:text-dark-text">
                  Special Honor &amp; Award (e.g., Shield)
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-deep-violet/80 dark:text-dark-lavender">
                  Dedicated recognition for standout first-blood solves, celebrated with a special non-cash honor such as a commemorative shield.
                </p>
              </div>
            </div>
          </div>

          <div className="glass-panel relative overflow-hidden rounded-2xl p-6 transition hover:border-raspberry/50 hover:shadow-sakura-glow dark:hover:border-raspberry-bright/50">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-brand to-raspberry text-white shadow-sm">
                <SpecialIcon className="h-6 w-6" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-orbitron text-xs font-bold uppercase tracking-widest text-raspberry dark:text-raspberry-rose">
                  {SPECIAL_PRIZE.place}
                </div>
                <div className="mt-1.5 font-orbitron text-lg font-extrabold text-deep-violet dark:text-dark-text">
                  {SPECIAL_PRIZE.amount}
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-deep-violet/80 dark:text-dark-lavender">
                  {SPECIAL_PRIZE.subtitle}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
