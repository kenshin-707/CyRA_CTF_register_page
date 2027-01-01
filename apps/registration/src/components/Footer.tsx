import {labels} from '../lib/schedule';
import { Link, useLocation } from 'react-router-dom';
import { Linkedin, Mail, MessageSquare } from 'lucide-react';
import { HOST_COLLEGE_NAME, ORGANIZER_CONTACT_EMAIL } from '../lib/constants';
import { useNavigationHelpers } from '../lib/navigation';
import type { EventConfig } from '../lib/types';

export function Footer({ config }: { config?: EventConfig }) {
  const { handleSectionClick, handleRegisterClick } = useNavigationHelpers();
  const legalLink = /^\/(register|checkout)\/*$/i.test(useLocation().pathname)
    ? { target: '_blank', rel: 'noopener noreferrer', title: 'Opens in a new tab' }
    : {};
  const contactEmail = config?.contact_email?.trim() || ORGANIZER_CONTACT_EMAIL;
  const discordUrl = config?.discord_invite_url?.trim() || '';
  const linkedinUrl = 'https://www.linkedin.com/company/cyra-community';

  return (
    <footer className="relative z-20 border-t border-indigo-brand/15 bg-white/45 py-12 backdrop-blur-xl dark:border-white/10 dark:bg-[#090814]/65">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-12">
          {/* Brand & Institutional Identity */}
          <div className="lg:col-span-4">
            <div className="flex items-center gap-3">
              <img
                src="/cyra_logo.jpeg"
                alt="CyRA Community Logo"
                className="h-10 w-auto shrink-0 rounded-xl border border-raspberry/35 object-contain dark:border-raspberry-bright/45"
              />
              <div>
                <div className="font-orbitron text-lg font-extrabold text-deep-violet dark:text-dark-text">
                  CyRA CTF 1.0 — {labels(config).month}
                </div>
                <p className="font-orbitron text-[11px] font-bold uppercase tracking-[0.22em] text-raspberry dark:text-raspberry-rose">
                  ENTER. EXPLOIT. CONQUER.
                </p>
              </div>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-deep-violet/80 dark:text-dark-lavender">
              Conducted by the CyRA Community, Department of Cyber Security and AI &amp; ML, {HOST_COLLEGE_NAME}.
            </p>

            {/* College & Emtron Logos */}
            <div className="mt-4 inline-flex flex-wrap items-center gap-4 rounded-2xl border border-indigo-brand/15 bg-[#0d0b18]/90 px-3.5 py-2 backdrop-blur-sm dark:border-white/15 dark:bg-white/5">
              <img
                src="/college_logo.png"
                alt={HOST_COLLEGE_NAME}
                className="h-9 w-auto max-w-[200px] object-contain"
              />
              <span aria-hidden="true" className="h-6 w-px bg-white/20" />
              <img
                src="/emtron_logo.png"
                alt="Emtron"
                className="h-9 w-auto object-contain"
              />
            </div>
          </div>

          {/* Quick Links */}
          <div className="lg:col-span-2">
            <h3 className="font-orbitron text-xs font-bold uppercase tracking-widest text-deep-violet dark:text-dark-text">
              Quick Links
            </h3>
            <ul className="mt-3.5 space-y-2 text-sm text-deep-violet/80 dark:text-dark-lavender">
              <li>
                <a
                  href="/#Home"
                  onClick={(e) => handleSectionClick(e, 'Home')}
                  className="transition hover:text-raspberry focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:hover:text-raspberry-rose"
                >
                  Home
                </a>
              </li>
              <li>
                <a
                  href="/#about"
                  onClick={(e) => handleSectionClick(e, 'about')}
                  className="transition hover:text-raspberry focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:hover:text-raspberry-rose"
                >
                  About
                </a>
              </li>
              <li>
                <a
                  href="/#timeline"
                  onClick={(e) => handleSectionClick(e, 'timeline')}
                  className="transition hover:text-raspberry focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:hover:text-raspberry-rose"
                >
                  Timeline
                </a>
              </li>
              <li>
                <a
                  href="/#prizes"
                  onClick={(e) => handleSectionClick(e, 'prizes')}
                  className="transition hover:text-raspberry focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:hover:text-raspberry-rose"
                >
                  Prizes
                </a>
              </li>
              <li>
                <Link
                  to="/register"
                  onClick={handleRegisterClick}
                  className="font-semibold text-raspberry hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:text-raspberry-rose"
                >
                  Register
                </Link>
              </li>
              <li>
                <Link
                  to="/rules"
                  className="transition hover:text-raspberry focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:hover:text-raspberry-rose"
                >
                  Rules &amp; FAQ
                </Link>
              </li>
              <li>
                <Link
                  to="/contact"
                  className="transition hover:text-raspberry focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:hover:text-raspberry-rose"
                >
                  Contact
                </Link>
              </li>
            </ul>
          </div>

          {/* Contact Information */}
          <div className="lg:col-span-4">
            <h3 className="font-orbitron text-xs font-bold uppercase tracking-widest text-deep-violet dark:text-dark-text">
              Contact Information
            </h3>
            <ul className="mt-3.5 space-y-2.5 text-sm text-deep-violet/80 dark:text-dark-lavender">
              <li>
                <a
                  href={`mailto:${contactEmail}`}
                  className="inline-flex items-center gap-2 whitespace-nowrap transition hover:text-raspberry focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:hover:text-raspberry-rose"
                >
                  <Mail className="h-3.5 w-3.5 shrink-0 text-raspberry dark:text-raspberry-rose" />
                  <span>{contactEmail}</span>
                </a>
              </li>
              <li>
                {discordUrl ? (
                  <a
                    href={discordUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 transition hover:text-raspberry focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:hover:text-raspberry-rose"
                  >
                    <MessageSquare className="h-3.5 w-3.5 shrink-0 text-raspberry dark:text-raspberry-rose" />
                    <span>Official Discord Server</span>
                  </a>
                ) : (
                  <Link
                    to="/contact"
                    className="inline-flex items-center gap-2 transition hover:text-raspberry focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:hover:text-raspberry-rose"
                  >
                    <MessageSquare className="h-3.5 w-3.5 shrink-0 text-raspberry dark:text-raspberry-rose" />
                    <span>Discord Server (Contact Page)</span>
                  </Link>
                )}
              </li>
              <li>
                <a
                  href={linkedinUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 transition hover:text-raspberry focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:hover:text-raspberry-rose"
                >
                  <Linkedin className="h-3.5 w-3.5 shrink-0 text-raspberry dark:text-raspberry-rose" />
                  <span>CyRA Community LinkedIn</span>
                </a>
              </li>
              <li>
                <Link
                  to="/contact"
                  className="inline-flex items-center gap-2 transition hover:text-raspberry focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:hover:text-raspberry-rose"
                >
                  <span>Coordinators &amp; Contact Page →</span>
                </Link>
              </li>
            </ul>
          </div>

          {/* Legal Links */}
          <div className="lg:col-span-2">
            <h3 className="font-orbitron text-xs font-bold uppercase tracking-widest text-deep-violet dark:text-dark-text">
              Legal
            </h3>
            <ul className="mt-3.5 space-y-2 text-sm text-deep-violet/80 dark:text-dark-lavender">
              {[
                ['/terms', 'Terms and Conditions'],
                ['/privacy', 'Privacy Policy'],
                ['/refund-policy', 'Refund Policy'],
              ].map(([to, title]) => (
                <li key={to}>
                  <Link
                    to={to}
                    {...legalLink}
                    className="transition hover:text-raspberry focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:hover:text-raspberry-rose"
                  >
                    {title}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-2 border-t border-indigo-brand/15 pt-6 text-xs text-deep-violet/70 dark:border-dark-primary/20 dark:text-dark-lavender/80 sm:flex-row sm:items-center">
          <span>© CyRA Community. All Rights Reserved.</span>
          <span>
            Department of Cyber Security and AI &amp; ML · {HOST_COLLEGE_NAME}
          </span>
        </div>
      </div>
    </footer>
  );
}
