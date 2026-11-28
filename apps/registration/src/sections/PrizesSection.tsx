import { Crown, Medal, Sparkles, Trophy } from 'lucide-react';

const PRIZES = [
  {
    place: 'First place',
    amount: '₹1,00,000',
    subtitle: 'Grand Champions · CyRA CTF 1.0',
    icon: Crown,
    featured: true,
  },
  {
    place: 'Second place',
    amount: '₹60,000',
    subtitle: 'First Runner-Up',
    icon: Trophy,
    featured: false,
  },
  {
    place: 'Third place',
    amount: '₹40,000',
    subtitle: 'Second Runner-Up',
    icon: Medal,
    featured: false,
  },
  {
    place: 'Special prizes',
    amount: 'To be announced',
    subtitle: 'Internal Awards, First Bloods & Category Honors',
    icon: Sparkles,
    featured: false,
  },
];

export function PrizesSection() {
  return (
    <section id="prizes" className="relative z-20 py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="text-center">
          <p className="font-orbitron text-xs font-bold uppercase tracking-[0.26em] text-raspberry dark:text-raspberry-rose">
            03 // Bounty &amp; Honors
          </p>
          <h2 className="mt-2 font-orbitron text-3xl font-extrabold text-deep-violet dark:text-dark-text sm:text-4xl">
            Prizes
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-deep-violet/80 dark:text-dark-lavender sm:text-base">
            Compete for cash bounties, certificates, and dedicated internal awards at the Convention Center.
          </p>
        </div>

        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {PRIZES.map((prize) => {
            const Icon = prize.icon;
            return (
              <div
                key={prize.place}
                className={`glass-panel relative overflow-hidden rounded-2xl p-6 transition hover:-translate-y-1 hover:border-raspberry/55 hover:shadow-raspberry-glow dark:hover:border-raspberry-bright/60 dark:hover:shadow-raspberry-dark-glow ${
                  prize.featured
                    ? 'border-raspberry/55 shadow-raspberry-glow dark:border-raspberry-bright/55 dark:shadow-raspberry-dark-glow'
                    : ''
                }`}
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-brand to-raspberry text-white shadow-sm">
                  <Icon className="h-6 w-6" />
                </div>
                <div className="mt-5 font-orbitron text-xs font-bold uppercase tracking-widest text-raspberry dark:text-raspberry-rose">
                  {prize.place}
                </div>
                <div className="mt-2 font-orbitron text-2xl font-black text-deep-violet dark:text-dark-text">
                  {prize.amount}
                </div>
                <p className="mt-2 text-sm text-deep-violet/75 dark:text-dark-lavender">
                  {prize.subtitle}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
