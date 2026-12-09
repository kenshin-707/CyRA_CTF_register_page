import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, Moon, Sun, UserPlus, X } from 'lucide-react';
import type { ThemeMode } from '../hooks/useTheme';
import { useNavigationHelpers, type HomeSectionId } from '../lib/navigation';

interface NavbarProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  activeSection: HomeSectionId;
  onSectionSelected?: (sectionId: HomeSectionId) => void;
}

const ACTIVE_LINK_CLASS =
  'border border-raspberry/30 bg-raspberry/10 font-semibold text-raspberry dark:border-raspberry-bright/40 dark:bg-raspberry/20 dark:text-raspberry-rose';
const INACTIVE_LINK_CLASS =
  'text-deep-violet/85 hover:bg-raspberry/10 hover:text-raspberry dark:text-dark-lavender dark:hover:bg-raspberry/15 dark:hover:text-raspberry-rose';

export function Navbar({
  theme,
  onToggleTheme,
  activeSection,
  onSectionSelected,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const { handleSectionClick, handleRegisterClick } = useNavigationHelpers(onSectionSelected);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const isRegisterRoute = location.pathname === '/register';
  const isRulesRoute = location.pathname === '/rules';
  const isContactRoute = location.pathname === '/contact';
  const isHomeRoute = location.pathname === '/' || location.pathname === '';
  const isSectionActive = (id: HomeSectionId) => isHomeRoute && activeSection === id;

  const navLinkClass = (active: boolean) =>
    `rounded-lg px-2.5 lg:px-3.5 py-2 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 ${
      active ? ACTIVE_LINK_CLASS : INACTIVE_LINK_CLASS
    }`;

  const mobileLinkClass = (active: boolean) =>
    `rounded-lg px-3 py-2 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 ${
      active
        ? 'border border-raspberry/30 bg-raspberry/10 font-bold text-raspberry dark:border-raspberry-bright/40 dark:bg-raspberry/20 dark:text-raspberry-rose'
        : 'text-deep-violet hover:bg-raspberry/10 hover:text-raspberry dark:text-dark-lavender'
    }`;

  return (
    <header className="sticky top-0 z-30 border-b border-indigo-brand/15 bg-white/85 backdrop-blur-lg dark:border-dark-primary/20 dark:bg-dark-bg/85">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
        <a
          href="/#Home"
          onClick={(e) => {
            setMobileOpen(false);
            handleSectionClick(e, 'Home');
          }}
          className="group flex items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/50"
        >
          <img
            src="/cyra_logo.jpeg"
            alt="CyRA Logo"
            className="h-10 w-auto shrink-0 rounded-xl border border-raspberry/40 object-contain shadow-sm transition group-hover:shadow-raspberry-glow dark:border-raspberry-bright/50 sm:h-11"
          />
          <div>
            <div className="font-orbitron text-base font-extrabold tracking-wider text-deep-violet dark:text-dark-text">
              CyRA <span className="text-raspberry dark:text-raspberry-rose">CTF 1.0</span>
            </div>
            <div className="font-jp text-[10px] tracking-widest text-deep-violet/70 dark:text-dark-lavender/80">
              JAN 2027
            </div>
          </div>
        </a>

        {/* Public Navigation: Home, About, Timeline, Prizes, Rules, Contact, Register */}
        <nav className="hidden items-center gap-1 md:flex">
          <a
            href="/#Home"
            onClick={(e) => handleSectionClick(e, 'Home')}
            aria-current={isSectionActive('Home') ? 'page' : undefined}
            className={navLinkClass(isSectionActive('Home'))}
          >
            Home
          </a>
          <a
            href="/#about"
            onClick={(e) => handleSectionClick(e, 'about')}
            aria-current={isSectionActive('about') ? 'location' : undefined}
            className={navLinkClass(isSectionActive('about'))}
          >
            About
          </a>
          <a
            href="/#timeline"
            onClick={(e) => handleSectionClick(e, 'timeline')}
            aria-current={isSectionActive('timeline') ? 'location' : undefined}
            className={navLinkClass(isSectionActive('timeline'))}
          >
            Timeline
          </a>
          <a
            href="/#prizes"
            onClick={(e) => handleSectionClick(e, 'prizes')}
            aria-current={isSectionActive('prizes') ? 'location' : undefined}
            className={navLinkClass(isSectionActive('prizes'))}
          >
            Prizes
          </a>
          <Link
            to="/rules"
            aria-current={isRulesRoute ? 'page' : undefined}
            className={navLinkClass(isRulesRoute)}
          >
            Rules
          </Link>
          <Link
            to="/contact"
            aria-current={isContactRoute ? 'page' : undefined}
            className={navLinkClass(isContactRoute)}
          >
            Contact
          </Link>
          <Link
            to="/register"
            onClick={handleRegisterClick}
            aria-current={isRegisterRoute ? 'page' : undefined}
            className={`flex items-center gap-1.5 ${navLinkClass(isRegisterRoute)}`}
          >
            <UserPlus className="h-4 w-4" />
            Register
          </Link>
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-indigo-brand/25 bg-pale-sky/60 text-deep-violet transition hover:border-raspberry hover:text-raspberry focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:border-dark-primary/30 dark:bg-dark-secondary dark:text-sakura-pink dark:hover:border-raspberry-bright dark:hover:text-raspberry-rose"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <Link
            to="/register"
            onClick={handleRegisterClick}
            className="hidden rounded-lg bg-indigo-brand px-4 py-2 font-orbitron text-xs font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-raspberry hover:shadow-raspberry-glow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/50 dark:bg-indigo-brand dark:hover:bg-raspberry-bright sm:inline-flex"
          >
            Register Now
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            aria-label="Toggle Menu"
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-menu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-indigo-brand/25 text-deep-violet hover:border-raspberry hover:text-raspberry focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:border-dark-primary/30 dark:text-dark-text md:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div
          id="mobile-nav-menu"
          className="border-t border-indigo-brand/15 bg-white px-4 py-3 dark:border-dark-primary/20 dark:bg-dark-bg md:hidden"
        >
          <div className="flex flex-col gap-1">
            <a
              href="/#Home"
              onClick={(e) => {
                setMobileOpen(false);
                handleSectionClick(e, 'Home');
              }}
              aria-current={isSectionActive('Home') ? 'page' : undefined}
              className={mobileLinkClass(isSectionActive('Home'))}
            >
              Home
            </a>
            <a
              href="/#about"
              onClick={(e) => {
                setMobileOpen(false);
                handleSectionClick(e, 'about');
              }}
              aria-current={isSectionActive('about') ? 'location' : undefined}
              className={mobileLinkClass(isSectionActive('about'))}
            >
              About
            </a>
            <a
              href="/#timeline"
              onClick={(e) => {
                setMobileOpen(false);
                handleSectionClick(e, 'timeline');
              }}
              aria-current={isSectionActive('timeline') ? 'location' : undefined}
              className={mobileLinkClass(isSectionActive('timeline'))}
            >
              Timeline
            </a>
            <a
              href="/#prizes"
              onClick={(e) => {
                setMobileOpen(false);
                handleSectionClick(e, 'prizes');
              }}
              aria-current={isSectionActive('prizes') ? 'location' : undefined}
              className={mobileLinkClass(isSectionActive('prizes'))}
            >
              Prizes
            </a>
            <Link
              to="/rules"
              onClick={() => setMobileOpen(false)}
              aria-current={isRulesRoute ? 'page' : undefined}
              className={mobileLinkClass(isRulesRoute)}
            >
              Rules &amp; FAQ
            </Link>
            <Link
              to="/contact"
              onClick={() => setMobileOpen(false)}
              aria-current={isContactRoute ? 'page' : undefined}
              className={mobileLinkClass(isContactRoute)}
            >
              Contact
            </Link>
            <Link
              to="/register"
              onClick={(e) => {
                setMobileOpen(false);
                handleRegisterClick(e);
              }}
              aria-current={isRegisterRoute ? 'page' : undefined}
              className={mobileLinkClass(isRegisterRoute)}
            >
              Register
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
