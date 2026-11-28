import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Compass, ShieldAlert, Terminal } from 'lucide-react';
import { useReducedMotion } from '../hooks/useReducedMotion';

export function HeroSection() {
  const reducedMotion = useReducedMotion();

  return (
    <section className="relative overflow-hidden border-b border-indigo-brand/15 pb-20 pt-14 dark:border-dark-primary/20 sm:pb-28 sm:pt-20">
      {/* Cyber Grid Backdrop */}
      <div aria-hidden="true" className="cyber-grid-bg pointer-events-none absolute inset-0 opacity-75" />

      {/* Radial Sakura / Raspberry / Cyber Illumination */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 h-[520px] w-[780px] -translate-x-1/2 rounded-full blur-3xl"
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
              Where Japanese cybernetic aesthetics meet relentless offensive security. Compete across online Jeopardy qualifiers and an on-campus King of the Hill finale in January 2027.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                to="/register"
                className="group inline-flex items-center gap-2.5 rounded-xl bg-indigo-brand px-7 py-3.5 font-orbitron text-sm font-bold uppercase tracking-wider text-white shadow-cyber-glow transition hover:-translate-y-0.5 hover:bg-raspberry hover:shadow-raspberry-glow focus:outline-none focus:ring-2 focus:ring-raspberry/50 dark:bg-indigo-brand dark:hover:bg-raspberry-bright dark:hover:shadow-raspberry-dark-glow"
              >
                Register Now
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Link>

              <a
                href="#about"
                className="inline-flex items-center gap-2.5 rounded-xl border border-indigo-brand/35 bg-white/85 px-6 py-3.5 font-orbitron text-sm font-bold uppercase tracking-wider text-deep-violet backdrop-blur transition hover:border-raspberry hover:bg-raspberry/10 hover:text-raspberry focus:outline-none focus:ring-2 focus:ring-raspberry/40 dark:border-dark-primary/40 dark:bg-dark-secondary/80 dark:text-dark-text dark:hover:border-raspberry-bright dark:hover:bg-raspberry/15 dark:hover:text-raspberry-rose"
              >
                <Compass className="h-4 w-4" />
                Explore Competition
              </a>
            </div>
          </motion.div>

          {/* Cybersecurity HUD Telemetry Card */}
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.8, delay: 0.15 }}
            className="lg:col-span-5"
          >
            <div className="glass-panel relative overflow-hidden rounded-2xl p-6 shadow-sakura-glow transition duration-300 hover:border-raspberry/45 hover:shadow-raspberry-glow dark:hover:border-raspberry-bright/50 dark:hover:shadow-raspberry-dark-glow">
              <div className="flex items-center justify-between border-b border-indigo-brand/15 pb-3 dark:border-dark-primary/25">
                <div className="flex items-center gap-2 font-orbitron text-xs font-bold uppercase tracking-widest text-indigo-brand dark:text-dark-lavender">
                  <Terminal className="h-4 w-4 text-raspberry dark:text-raspberry-rose" />
                  CYRA-NODE // JAN 2027
                </div>
                <span className="rounded border border-raspberry/35 bg-raspberry/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-raspberry dark:border-raspberry-bright/45 dark:bg-raspberry/20 dark:text-raspberry-rose">
                  STATUS: ENLISTING
                </span>
              </div>

              <div className="mt-5 space-y-3 font-mono text-xs sm:text-sm">
                <div className="flex justify-between rounded-lg bg-pale-sky/55 px-3.5 py-2.5 dark:bg-dark-bg/70">
                  <span className="text-deep-violet/75 dark:text-dark-lavender">HOST_INSTITUTION</span>
                  <span className="text-right font-semibold text-deep-violet dark:text-dark-text">Sree Sakthi Eng. College</span>
                </div>
                <div className="flex justify-between rounded-lg bg-pale-sky/55 px-3.5 py-2.5 dark:bg-dark-bg/70">
                  <span className="text-deep-violet/75 dark:text-dark-lavender">PRIZE_POOL</span>
                  <span className="font-bold text-raspberry dark:text-raspberry-rose">₹2,00,000+</span>
                </div>
                <div className="flex justify-between rounded-lg bg-pale-sky/55 px-3.5 py-2.5 dark:bg-dark-bg/70">
                  <span className="text-deep-violet/75 dark:text-dark-lavender">SQUAD_SIZE</span>
                  <span className="font-semibold text-deep-violet dark:text-dark-text">1 – 4 Operatives</span>
                </div>
                <div className="flex justify-between rounded-lg bg-pale-sky/55 px-3.5 py-2.5 dark:bg-dark-bg/70">
                  <span className="text-deep-violet/75 dark:text-dark-lavender">ENTRY_FEE</span>
                  <span className="font-semibold text-deep-violet dark:text-dark-text">₹250 / participant</span>
                </div>
              </div>

              <div className="mt-5 flex items-center gap-2.5 rounded-xl border border-raspberry/30 bg-raspberry/10 px-3.5 py-2.5 text-xs font-medium text-deep-violet dark:border-raspberry-bright/40 dark:bg-raspberry/15 dark:text-dark-text">
                <ShieldAlert className="h-4 w-4 shrink-0 text-raspberry dark:text-raspberry-rose" />
                <span>Dedicated Internal &amp; External competition tracks and awards.</span>
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
