import { useState, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import {
  Building2,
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
import type { AdminUserRecord } from '../../lib/types';
import { signOutAdmin } from '../services/adminService';

const NAV_ITEMS = [
  { to: '/k3nsh1n/dashboard', label: 'Dashboard Overview', icon: LayoutDashboard },
  { to: '/k3nsh1n/teams', label: 'Team Registrations', icon: Users },
  { to: '/k3nsh1n/internal-participants', label: 'Internal Participants', icon: Building2 },
  { to: '/k3nsh1n/external-participants', label: 'External Participants', icon: Globe },
  { to: '/k3nsh1n/payments', label: 'Payment Verification', icon: CreditCard },
  { to: '/k3nsh1n/documents', label: 'Document Vault', icon: FolderLock },
  { to: '/k3nsh1n/credentials', label: 'Credentials & Passwords', icon: KeyRound },
  { to: '/k3nsh1n/export', label: 'Credential CSV Export', icon: Download },
  { to: '/k3nsh1n/emails', label: 'Resend Email Manager', icon: Mail },
  { to: '/k3nsh1n/config', label: 'Event Configuration', icon: Sliders },
  { to: '/k3nsh1n/settings', label: 'Admin Settings', icon: Settings },
] as const;

export function AdminShell({
  admin,
  loading,
  registrationOpen,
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
  registrationOpen: boolean | null;
  togglingRegistration: boolean;
  banner: { type: 'ok' | 'err'; text: string } | null;
  onDismissBanner: () => void;
  onRefresh: () => void;
  onToggleRegistration: () => void;
  onSignedOut: () => void;
  children: ReactNode;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[#0f0b1d] p-4">
      <div>
        <div className="flex items-center gap-3 border-b border-[#8B75FF]/20 pb-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#5B3DF5] font-orbitron text-sm font-black text-white">
            C
          </div>
          <div>
            <div className="font-orbitron text-sm font-bold text-white">CyRA ADMIN</div>
            <div className="font-mono text-[10px] text-[#FF9FCA]">OPS CONSOLE · /k3nsh1n</div>
          </div>
        </div>

        <nav className="mt-4 space-y-1">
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
      </div>

      <div className="border-t border-[#8B75FF]/20 pt-4 text-xs">
        <div className="truncate font-semibold text-white">{admin.full_name}</div>
        <div className="truncate text-[11px] text-[#BCAEFF]">{admin.email}</div>
        <div className="mt-1 font-mono text-[10px] uppercase text-[#FF9FCA]">Role: {admin.role}</div>
        <button
          type="button"
          onClick={async () => {
            await signOutAdmin();
            onSignedOut();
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
    <div className="flex min-h-screen bg-[#090814] text-[#F5F1FF]">
      <aside className="hidden w-64 shrink-0 border-r border-[#8B75FF]/20 lg:block">
        {sidebarContent}
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 border-r border-[#8B75FF]/20">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setSidebarOpen(false)}
            className="flex-1 bg-black/60"
          />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-[#8B75FF]/20 bg-[#090814]/90 px-4 py-3 backdrop-blur sm:px-6">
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
            {registrationOpen !== null && (
              <button
                type="button"
                disabled={togglingRegistration}
                onClick={onToggleRegistration}
                title={
                  registrationOpen
                    ? 'Click to close public registration'
                    : 'Click to open public registration'
                }
                className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition disabled:opacity-50 ${
                  registrationOpen
                    ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                    : 'border-rose-500/45 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
                }`}
              >
                <Power className="h-3.5 w-3.5" />
                <span>
                  {togglingRegistration
                    ? 'Updating...'
                    : registrationOpen
                      ? 'Registration: OPEN (Click to Close)'
                      : 'Registration: CLOSED (Click to Open)'}
                </span>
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

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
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
