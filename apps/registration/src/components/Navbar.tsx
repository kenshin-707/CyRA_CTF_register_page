import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, Moon, Sparkles, Sun, UserPlus, X } from 'lucide-react';
import type { ThemeMode } from '../hooks/useTheme';

interface NavbarProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onReplayIntro: () => void;
}

export function Navbar({ theme, onToggleTheme, onReplayIntro }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  const sectionLink = (hash: string) => (location.pathname === '/' ? hash : `/${hash}`);

  return (
    <header className="sticky top-0 z-30 border-b border-indigo-brand/15 bg-white/85 backdrop-blur-lg dark:border-dark-primary/20 dark:bg-dark-bg/85">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
        <Link to="/" className="group flex items-center gap-3 focus:outline-none focus:ring-2 focus:ring-raspberry/50 rounded-xl">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-raspberry/40 bg-gradient-to-br from-indigo-brand to-raspberry font-calligraphy text-lg font-bold text-white shadow-sm transition group-hover:scale-105 group-hover:shadow-raspberry-glow dark:border-raspberry-bright/50">
            桜
          </div>
          <div>
            <div className="font-orbitron text-base font-extrabold tracking-wider text-deep-violet dark:text-dark-text">
              CyRA <span className="text-raspberry dark:text-raspberry-rose">CTF 1.0</span>
            </div>
            <div className="font-jp text-[10px] tracking-widest text-deep-violet/70 dark:text-dark-lavender/80">
              SREE SAKTHI · JAN 2027
            </div>
          </div>
        </Link>

        {/* Public Navigation: Home, About, Timeline, Prizes, Register */}
        <nav className="hidden items-center gap-1 md:flex">
          <Link
            to="/"
            className={`rounded-lg px-3.5 py-2 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-raspberry/40 ${
              location.pathname === '/'
                ? 'border border-raspberry/30 bg-raspberry/10 font-semibold text-raspberry dark:border-raspberry-bright/40 dark:bg-raspberry/20 dark:text-raspberry-rose'
                : 'text-deep-violet/85 hover:bg-raspberry/10 hover:text-raspberry dark:text-dark-lavender dark:hover:bg-raspberry/15 dark:hover:text-raspberry-rose'
            }`}
          >
            Home
          </Link>
          <a
            href={sectionLink('#about')}
            className="rounded-lg px-3.5 py-2 text-sm font-medium text-deep-violet/85 transition hover:bg-raspberry/10 hover:text-raspberry focus:outline-none focus:ring-2 focus:ring-raspberry/40 dark:text-dark-lavender dark:hover:bg-raspberry/15 dark:hover:text-raspberry-rose"
          >
            About
          </a>
          <a
            href={sectionLink('#timeline')}
            className="rounded-lg px-3.5 py-2 text-sm font-medium text-deep-violet/85 transition hover:bg-raspberry/10 hover:text-raspberry focus:outline-none focus:ring-2 focus:ring-raspberry/40 dark:text-dark-lavender dark:hover:bg-raspberry/15 dark:hover:text-raspberry-rose"
          >
            Timeline
          </a>
          <a
            href={sectionLink('#prizes')}
            className="rounded-lg px-3.5 py-2 text-sm font-medium text-deep-violet/85 transition hover:bg-raspberry/10 hover:text-raspberry focus:outline-none focus:ring-2 focus:ring-raspberry/40 dark:text-dark-lavender dark:hover:bg-raspberry/15 dark:hover:text-raspberry-rose"
          >
            Prizes
          </a>
          <Link
            to="/register"
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-raspberry/40 ${
              location.pathname === '/register'
                ? 'border border-raspberry/30 bg-raspberry/10 font-semibold text-raspberry dark:border-raspberry-bright/40 dark:bg-raspberry/20 dark:text-raspberry-rose'
                : 'text-deep-violet/85 hover:bg-raspberry/10 hover:text-raspberry dark:text-dark-lavender dark:hover:bg-raspberry/15 dark:hover:text-raspberry-rose'
            }`}
          >
            <UserPlus className="h-4 w-4" />
            Register
          </Link>
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onReplayIntro}
            title="Replay Calligraphy Intro"
            className="hidden items-center gap-1.5 rounded-lg border border-indigo-brand/25 px-3 py-1.5 text-xs font-medium text-deep-violet transition hover:border-raspberry hover:bg-raspberry/10 hover:text-raspberry focus:outline-none focus:ring-2 focus:ring-raspberry/40 dark:border-dark-primary/30 dark:text-dark-lavender dark:hover:border-raspberry-bright dark:hover:bg-raspberry/15 dark:hover:text-raspberry-rose sm:inline-flex"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Intro
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-indigo-brand/25 bg-pale-sky/60 text-deep-violet transition hover:border-raspberry hover:text-raspberry focus:outline-none focus:ring-2 focus:ring-raspberry/40 dark:border-dark-primary/30 dark:bg-dark-secondary dark:text-sakura-pink dark:hover:border-raspberry-bright dark:hover:text-raspberry-rose"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <Link
            to="/register"
            className="hidden rounded-lg bg-indigo-brand px-4 py-2 font-orbitron text-xs font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-raspberry hover:shadow-raspberry-glow focus:outline-none focus:ring-2 focus:ring-raspberry/50 dark:bg-indigo-brand dark:hover:bg-raspberry-bright sm:inline-flex"
          >
            Register Now
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            aria-label="Toggle Menu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-indigo-brand/25 text-deep-violet hover:border-raspberry hover:text-raspberry dark:border-dark-primary/30 dark:text-dark-text md:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-indigo-brand/15 bg-white px-4 py-3 dark:border-dark-primary/20 dark:bg-dark-bg md:hidden">
          <div className="flex flex-col gap-1">
            <Link
              to="/"
              onClick={() => setMobileOpen(false)}
              className="rounded-lg px-3 py-2 text-sm font-medium text-deep-violet hover:bg-raspberry/10 hover:text-raspberry dark:text-dark-lavender"
            >
              Home
            </Link>
            <a
              href={sectionLink('#about')}
              onClick={() => setMobileOpen(false)}
              className="rounded-lg px-3 py-2 text-sm font-medium text-deep-violet hover:bg-raspberry/10 hover:text-raspberry dark:text-dark-lavender"
            >
              About
            </a>
            <a
              href={sectionLink('#timeline')}
              onClick={() => setMobileOpen(false)}
              className="rounded-lg px-3 py-2 text-sm font-medium text-deep-violet hover:bg-raspberry/10 hover:text-raspberry dark:text-dark-lavender"
            >
              Timeline
            </a>
            <a
              href={sectionLink('#prizes')}
              onClick={() => setMobileOpen(false)}
              className="rounded-lg px-3 py-2 text-sm font-medium text-deep-violet hover:bg-raspberry/10 hover:text-raspberry dark:text-dark-lavender"
            >
              Prizes
            </a>
            <Link
              to="/register"
              onClick={() => setMobileOpen(false)}
              className="rounded-lg border border-raspberry/30 bg-raspberry/10 px-3 py-2 text-sm font-bold text-raspberry dark:border-raspberry-bright/40 dark:bg-raspberry/20 dark:text-raspberry-rose"
            >
              Register
            </Link>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onReplayIntro();
              }}
              className="rounded-lg px-3 py-2 text-left text-sm font-medium text-deep-violet hover:text-raspberry dark:text-dark-lavender"
            >
              Replay Calligraphy Intro
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
