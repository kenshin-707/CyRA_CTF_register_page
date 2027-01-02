import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, Moon, Sun, UserPlus, X } from 'lucide-react';
import { pdfMode } from '../registration/pdfMode';
import type { ThemeMode } from '../hooks/useTheme';
import { useNavigationHelpers, type HomeSectionId } from '../lib/navigation';

interface NavbarProps {
  eventMonth:string;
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
  eventMonth,
  theme,
  onToggleTheme,
  activeSection,
  onSectionSelected,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const mobileMenuButtonRef = useRef<HTMLButtonElement | null>(null);
  const mobileMenuRef = useRef<HTMLDivElement | null>(null);
  const location = useLocation();
  const { handleSectionClick, handleRegisterClick } = useNavigationHelpers(onSectionSelected);

  useEffect(() => {
    const updateScrolled = () => setScrolled(window.scrollY > 24);
    updateScrolled();
    window.addEventListener('scroll', updateScrolled, { passive: true });
    return () => window.removeEventListener('scroll', updateScrolled);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if ((e.target as Element).closest('dialog')) return;
      if (mobileMenuRef.current && !mobileMenuRef.current.contains(e.target as Node) && !mobileMenuButtonRef.current?.contains(e.target as Node)) {
        setMobileOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
        mobileMenuButtonRef.current?.focus();
        return;
      }
      if (e.key !== 'Tab' || !mobileMenuRef.current) return;
      const focusable = mobileMenuRef.current.querySelectorAll<HTMLElement>('a, button, [tabindex]:not([tabindex="-1"])');
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.setTimeout(() => mobileMenuRef.current?.querySelector<HTMLElement>('a, button')?.focus(), 0);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileOpen]);

  useEffect(() => setMobileOpen(false), [location.pathname]);

  const isRegisterRoute = location.pathname === '/register';
  const isRulesRoute = location.pathname === '/rules';
  const isContactRoute = location.pathname === '/contact';
  const isHomeRoute = location.pathname === '/' || location.pathname === '';
  const isSectionActive = (id: HomeSectionId) => isHomeRoute && activeSection === id;

  const navLinkClass = (active: boolean) =>
    `whitespace-nowrap rounded-lg px-2 xl:px-3 py-2 text-xs xl:text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 ${
      active ? ACTIVE_LINK_CLASS : INACTIVE_LINK_CLASS
    }`;

  const mobileLinkClass = (active: boolean) =>
    `rounded-lg px-3 py-2 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 ${
      active
        ? 'border border-raspberry/30 bg-raspberry/10 font-bold text-raspberry dark:border-raspberry-bright/40 dark:bg-raspberry/20 dark:text-raspberry-rose'
        : 'text-deep-violet hover:bg-raspberry/10 hover:text-raspberry dark:text-dark-lavender'
    }`;

  return (
    <header className="sticky top-2.5 z-30 mx-auto w-full max-w-7xl px-2.5 sm:top-3.5 sm:px-6 lg:px-8">
      <div
        className={`border transition-[background-color,border-color,box-shadow,backdrop-filter] duration-200 ${
          scrolled
            ? 'rounded-2xl border-white/60 bg-white/55 shadow-[0_8px_28px_rgba(36,21,77,0.08)] backdrop-blur-xl dark:border-white/15 dark:bg-[#100E1D]/65 dark:shadow-[0_10px_32px_rgba(0,0,0,0.42)]'
            : 'border-transparent bg-transparent'
        }`}
      >
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 sm:px-5 sm:py-3">
          <a
            href="/#Home"
            onClick={(e) => {
              setMobileOpen(false);
              handleSectionClick(e, 'Home');
            }}
            className="group flex shrink-0 items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/50 sm:gap-3"
          >
            <img
              src="/cyra_logo.jpeg"
              alt="CyRA Logo"
              className="h-9 w-auto shrink-0 rounded-xl border border-raspberry/40 object-contain shadow-sm transition group-hover:shadow-raspberry-glow dark:border-raspberry-bright/50 sm:h-10 lg:h-11"
            />
            <div>
              <div className="font-orbitron text-sm font-extrabold tracking-wider text-deep-violet dark:text-dark-text sm:text-base">
                CyRA <span className="text-raspberry dark:text-raspberry-rose">CTF 1.0</span>
              </div>
              <div className="font-jp text-[10px] tracking-widest text-deep-violet/70 dark:text-dark-lavender/80">
                {eventMonth}
              </div>
            </div>
          </a>

          {/* Public Navigation: Home, About, Timeline, Prizes, Rules, Contact, Register */}
          <nav className="hidden items-center gap-0.5 lg:flex xl:gap-1">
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

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-indigo-brand/20 bg-white/55 text-deep-violet backdrop-blur-md transition hover:border-raspberry hover:text-raspberry focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:border-white/15 dark:bg-white/5 dark:text-sakura-pink dark:hover:border-raspberry-bright dark:hover:text-raspberry-rose"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {!(pdfMode && location.pathname === '/register') && (
            <Link
              to="/register"
              onClick={handleRegisterClick}
              className="hidden shrink-0 whitespace-nowrap rounded-xl bg-indigo-brand px-4 py-2 font-orbitron text-xs font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-raspberry hover:shadow-raspberry-glow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/50 dark:bg-indigo-brand dark:hover:bg-raspberry-bright sm:inline-flex"
            >
              Register Now
            </Link>
          )}

          <button
            type="button"
            ref={mobileMenuButtonRef}
            onClick={() => setMobileOpen((o) => !o)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-menu"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-indigo-brand/20 bg-white/55 text-deep-violet backdrop-blur-md hover:border-raspberry hover:text-raspberry focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:border-white/15 dark:bg-white/5 dark:text-dark-text lg:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div
          id="mobile-nav-menu"
          ref={mobileMenuRef}
          className={`border-t border-indigo-brand/15 bg-white/95 px-4 py-3 shadow-lg backdrop-blur-xl dark:border-white/10 dark:bg-[#100E1D]/95 lg:hidden ${
            scrolled ? 'rounded-b-2xl' : 'mt-2 rounded-2xl border'
          }`}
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
      </div>
    </header>
  );
}
