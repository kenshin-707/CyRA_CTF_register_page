import { FEE_PER_PARTICIPANT_INR } from '../lib/constants';
import {labels} from '../lib/schedule';
import { Award, Cpu, Flag, IndianRupee, Layers, ShieldCheck, Users } from 'lucide-react';
import type { EventConfig } from '../lib/types';

export function AboutSection({ config }: { config?: EventConfig }) {
  const feePerParticipant = config?.fee_per_participant_inr ?? FEE_PER_PARTICIPANT_INR;
  const minTeamSize = config?.min_team_size ?? 1;
  const maxTeamSize = config?.max_team_size ?? 4;
  const maxFee = feePerParticipant * maxTeamSize;
  return (
    <section id="about" className="relative z-20 scroll-mt-24 py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <p className="font-orbitron text-xs font-bold uppercase tracking-[0.26em] text-raspberry dark:text-raspberry-rose">
            01 // About the competition
          </p>
          <h2 className="mt-2 font-orbitron text-3xl font-extrabold text-deep-violet dark:text-dark-text sm:text-4xl">
            Two Arenas. One Unforgettable CTF.
          </h2>
          <p className="mt-4 text-base leading-relaxed text-deep-violet/85 dark:text-dark-lavender sm:text-lg">
            CyRA CTF 1.0 is conducted by the{' '}
            <strong className="text-deep-violet dark:text-dark-text">
              CyRA Community, Department of Cyber Security and AI &amp; ML, Sree Sakthi Engineering College
            </strong>
            . Built to test real-world adversarial thinking, collaborative speed, and tactical defense under pressure.
          </p>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-2">
          <div className="glass-panel rounded-2xl p-6 transition hover:border-raspberry/50 hover:shadow-raspberry-glow dark:hover:border-raspberry-bright/50 dark:hover:shadow-raspberry-dark-glow">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-brand/15 text-indigo-brand dark:bg-dark-primary/20 dark:text-dark-primary">
                <Flag className="h-5 w-5" />
              </div>
              <div>
                <span className="font-mono text-xs font-semibold uppercase tracking-widest text-raspberry dark:text-raspberry-rose">
                  {labels(config).qualifiers}
                </span>
                <h3 className="font-orbitron text-xl font-bold text-deep-violet dark:text-dark-text">
                  Round 1: Jeopardy — Online Qualifiers
                </h3>
              </div>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-deep-violet/80 dark:text-dark-lavender">
              {labels(config).duration} remote Jeopardy format spanning Web, PWN, Reverse Engineering (RE), Cryptography, Linux, Forensics, OSINT, Misc, and Threat Intelligence. Top squads qualify for the live finals.
            </p>
          </div>

          <div className="glass-panel rounded-2xl p-6 transition hover:border-raspberry/50 hover:shadow-raspberry-glow dark:hover:border-raspberry-bright/50 dark:hover:shadow-raspberry-dark-glow">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-raspberry/15 text-raspberry dark:bg-raspberry/25 dark:text-raspberry-rose">
                <Cpu className="h-5 w-5" />
              </div>
              <div>
                <span className="font-mono text-xs font-semibold uppercase tracking-widest text-raspberry dark:text-raspberry-rose">
                  {labels(config).finals}
                </span>
                <h3 className="font-orbitron text-xl font-bold text-deep-violet dark:text-dark-text">
                  Round 2: King of the Hill — Offline Finals
                </h3>
              </div>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-deep-violet/80 dark:text-dark-lavender">
              On-campus King of the Hill (KoTH) competition where finalists race to compromise target systems, claim privileged ownership on the hill, and hold control across live timed rounds at Sree Sakthi Engineering College.
            </p>
          </div>
        </div>

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <div className="glass-panel flex items-start gap-4 rounded-2xl p-5 transition hover:border-raspberry/40 dark:hover:border-raspberry-bright/45">
            <Award className="mt-0.5 h-6 w-6 shrink-0 text-raspberry dark:text-raspberry-rose" />
            <div>
              <h4 className="font-orbitron text-base font-bold text-deep-violet dark:text-dark-text">
                Cash Awards &amp; Certificates · {labels(config).awards}
              </h4>
              <p className="mt-1 text-sm text-deep-violet/80 dark:text-dark-lavender">
                Top-performing teams will receive cash awards along with certificates recognizing their participation and achievements in CyRA CTF 1.0.
              </p>
            </div>
          </div>

          <div className="glass-panel flex items-start gap-4 rounded-2xl border-raspberry/25 p-5 transition hover:border-raspberry/45 dark:border-raspberry-bright/30 dark:hover:border-raspberry-bright/55">
            <div className="flex shrink-0 items-center gap-1">
              <Layers className="mt-0.5 h-6 w-6 text-indigo-brand dark:text-dark-primary" />
              <ShieldCheck className="mt-0.5 h-5 w-5 text-raspberry dark:text-raspberry-rose" />
            </div>
            <div>
              <h4 className="font-orbitron text-base font-bold text-deep-violet dark:text-dark-text">
                Separate Internal Track
              </h4>
              <p className="mt-1 text-sm text-deep-violet/80 dark:text-dark-lavender">
                Internal college teams compete separately in a dedicated internal track with their own exclusive awards and are not included in the external teams&apos; prize pool.
              </p>
            </div>
          </div>
        </div>

        {/* Registration Fee & Team Size Info */}
        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <div className="glass-panel flex items-start gap-4 rounded-2xl p-5 transition hover:border-raspberry/45 dark:hover:border-raspberry-bright/50">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-raspberry/15 text-raspberry dark:bg-raspberry/25 dark:text-raspberry-rose">
              <IndianRupee className="h-5 w-5" />
            </div>
            <div>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-raspberry dark:text-raspberry-rose">
                Registration Fee
              </span>
              <h4 className="mt-0.5 font-orbitron text-base font-bold text-deep-violet dark:text-dark-text">
                ₹{feePerParticipant} per Participant
              </h4>
              <p className="mt-1 text-sm text-deep-violet/80 dark:text-dark-lavender">
                Total registration fee depends on the number of team members (from ₹{feePerParticipant * minTeamSize} for {minTeamSize} member up to ₹{maxFee.toLocaleString()} for {maxTeamSize} members).
              </p>
            </div>
          </div>

          <div className="glass-panel flex items-start gap-4 rounded-2xl p-5 transition hover:border-raspberry/45 dark:hover:border-raspberry-bright/50">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-brand/15 text-indigo-brand dark:bg-dark-primary/20 dark:text-dark-primary">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-indigo-brand dark:text-dark-primary">
                Team Composition
              </span>
              <h4 className="mt-0.5 font-orbitron text-base font-bold text-deep-violet dark:text-dark-text">
                {minTeamSize} to {maxTeamSize} Members per Team
              </h4>
              <p className="mt-1 text-sm text-deep-violet/80 dark:text-dark-lavender">
                Compete solo (minimum {minTeamSize}) or as a squad of up to {maxTeamSize} participants, including the team leader.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
