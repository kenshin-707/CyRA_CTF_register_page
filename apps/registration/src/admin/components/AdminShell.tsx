import { freshSchema } from '../../registration/pdfMode';
import { useState, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import {
  Building2,
  Calendar,
  CreditCard,
  Download,
  FolderLock,
  Globe,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Power,
  RefreshCw,
  Settings,
  Sliders,
  Users,
  X,
} from 'lucide-react';
import type { AdminUserRecord, PublicRegistrationStats } from '../../lib/types';
import { signOutAdmin } from '../services/adminService';

const NAV_ITEMS = [
  { to: '/k3nsh1n/dashboard', label: 'Dashboard Overview', icon: LayoutDashboard },
  { to: '/k3nsh1n/teams', label: 'Team Registrations', icon: Users },
  { to: '/k3nsh1n/internal-teams', label: 'Internal Teams', icon: Building2 },
  { to: '/k3nsh1n/external-teams', label: 'External Teams', icon: Globe },
  {
    to: '/k3nsh1n/payments',
    label: freshSchema ? 'Gateway Orders' : 'Payment Verification',
    icon: CreditCard,
  },
  { to: '/k3nsh1n/documents', label: 'Document Vault', icon: FolderLock },
  { to: '/k3nsh1n/credentials', label: 'Credentials & Passwords', icon: KeyRound },
  { to: '/k3nsh1n/export', label: 'Credential CSV Export', icon: Download },
  { to: '/k3nsh1n/emails', label: 'Email Management', icon: Mail },
  { to: '/k3nsh1n/config', label: 'Event Configuration', icon: Sliders },
  { to: '/k3nsh1n/timeline', label: 'Timeline Management', icon: Calendar },
  { to: '/k3nsh1n/settings', label: 'Admin Settings', icon: Settings },
] as const;

export function AdminShell({
  admin,
  loading,
  registrationState,
  togglingRegistration,
  banner,
  onDismissBanner,
  onRefresh,
  onToggleRegistration,
  onSignedOut,
  children,
}: {
  admin: AdminUserRecord;
  loading: boolean;
  registrationState: PublicRegistrationStats | null;
  togglingRegistration: boolean;
  banner: { type: 'ok' | 'err'; text: string } | null;
  onDismissBanner: () => void;
  onRefresh: () => void;
  onToggleRegistration: () => void;
  onSignedOut: () => void;
  children: ReactNode;
}) {
  const [logoutError, setLogoutError] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const regIsOpen = registrationState?.registration_status === 'open';
  const regLabel = registrationState
    ? regIsOpen
      ? 'Registration: OPEN (Click to Close)'
      : 'Registration: CLOSED (Click to Reopen)'
    : null;

  const sidebarContent = (
    <div className="flex h-full min-h-0 flex-col bg-[#0f0b1d]">
      <div className="shrink-0 p-4 pb-0">
        <div className="flex items-center gap-3 border-b border-[#8B75FF]/20 pb-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#5B3DF5] font-orbitron text-sm font-black text-white">
            C
          </div>
          <div>
            <div className="font-orbitron text-sm font-bold text-white">CyRA ADMIN</div>
            <div className="font-mono text-[10px] text-[#FF9FCA]">OPS CONSOLE · /k3nsh1n</div>
          </div>
        </div>
      </div>

      <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto p-4 pt-3">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                  isActive
                    ? 'bg-[#5B3DF5] text-white shadow-sm'
                    : 'text-[#BCAEFF] hover:bg-[#151126] hover:text-white'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="shrink-0 border-t border-[#8B75FF]/20 bg-[#0f0b1d] p-4 text-xs">
        <div className="truncate font-semibold text-white">{admin.full_name}</div>
        <div className="truncate text-[11px] text-[#BCAEFF]">{admin.email}</div>
        <div className="mt-1 font-mono text-[10px] uppercase text-[#FF9FCA]">
          Role: {admin.role}
        </div>
        {logoutError && (
          <p role="alert" className="text-xs text-rose-300">
            {logoutError}
          </p>
        )}
        <button
          type="button"
          onClick={async () => {
            try {
              await signOutAdmin();
              onSignedOut();
            } catch {
              setLogoutError('Sign-out was not confirmed. Check your connection and retry.');
            }
          }}
          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 py-2 font-semibold text-rose-300 hover:bg-rose-500/20"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#090814] text-[#F5F1FF] lg:h-screen lg:overflow-hidden">
      <aside className="hidden w-64 shrink-0 border-r border-[#8B75FF]/20 lg:flex lg:h-screen lg:flex-col">
        {sidebarContent}
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="h-full w-64 border-r border-[#8B75FF]/20">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setSidebarOpen(false)}
            className="flex-1 bg-black/60"
          />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col lg:h-screen lg:overflow-hidden">
        <header className="flex shrink-0 items-center justify-between border-b border-[#8B75FF]/20 bg-[#090814]/90 px-4 py-3 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
              className="rounded-lg border border-[#8B75FF]/30 p-1.5 text-[#BCAEFF] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="font-mono text-xs text-[#BCAEFF]">
              CyRA CTF 1.0 · Security Operations &amp; Private Document Console
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {regLabel && (
              <button
                type="button"
                disabled
                title="Registration locked until gateway verification"
                onClick={onToggleRegistration}
                className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition disabled:opacity-50 ${
                  regIsOpen
                    ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                    : 'border-rose-500/45 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
                }`}
              >
                <Power className="h-3.5 w-3.5" />
                <span>{togglingRegistration ? 'Updating...' : regLabel}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#8B75FF]/35 px-3 py-1.5 text-xs font-semibold text-[#BCAEFF] hover:border-[#FF9FCA] hover:text-[#FF9FCA]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Sync Data
            </button>
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          {banner && (
            <div
              className={`mb-5 flex items-center justify-between rounded-xl border px-4 py-3 text-xs ${
                banner.type === 'ok'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                  : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              }`}
            >
              <span>{banner.text}</span>
              <button type="button" onClick={onDismissBanner} aria-label="Dismiss">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {children}
        </main>
      </div>
    </div>
  );
}
