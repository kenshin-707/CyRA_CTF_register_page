import {labels} from '../../lib/schedule';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  FolderLock,
  KeyRound,
  Mail,
  Power,
  Users,
  XCircle,
} from 'lucide-react';
import { MAX_PARTICIPANT_CAPACITY } from '../../lib/constants';
import type {
  AdminDashboardSummary,
  PublicRegistrationStats,
  TeamRecord,
} from '../../lib/types';
import { StatusBadge } from '../components/StatusBadge';
import { TeamDetailModal } from '../components/TeamDetailModal';

export function OverviewModule({
  summary,
  recentTeams,
  registrationState,
  outgoingEmailsEnabled,
  togglingRegistration,
  onToggleRegistration,
  onReload,
  onNotice,
}: {
  summary: AdminDashboardSummary | null;
  recentTeams: TeamRecord[];
  registrationState: PublicRegistrationStats | null;
  outgoingEmailsEnabled: boolean;
  togglingRegistration: boolean;
  onToggleRegistration: () => void;
  onReload: () => Promise<void>;
  onNotice: (type: 'ok' | 'err', text: string) => void;
}) {
  const [inspectTeamId, setInspectTeamId] = useState<string | null>(null);

  const activeParticipants = summary?.total_participants ?? 0;
  const remainingSlots = Math.max(0, MAX_PARTICIPANT_CAPACITY - activeParticipants);
  const credsGenerated = summary?.credentials_generated ?? 0;
  const provisioned = summary?.platform_provisioned ?? 0;
  const emailsSent = summary?.emails_sent ?? 0;
  const emailsFailed = summary?.emails_failed ?? 0;
  const pendingPayments = summary?.pending_payments ?? 0;
  const failedUploads = summary?.failed_uploads ?? 0;

  const isOpen = registrationState?.registration_status === 'open';

  const cards = [
    { label: 'Total Teams', value: summary?.total_teams ?? 0, icon: Users },
    { label: 'Active Participants', value: activeParticipants, icon: Users },
    {
      label: 'Internal / External',
      value: `${summary?.internal_teams ?? 0} / ${summary?.external_teams ?? 0}`,
      icon: Users,
    },
    {
      label: 'Pending Payments',
      value: pendingPayments,
      icon: CreditCard,
      highlight: pendingPayments > 0,
    },
    { label: 'Approved Registrations', value: summary?.approved_registrations ?? 0, icon: CheckCircle2 },
    { label: 'Rejected Registrations', value: summary?.rejected_registrations ?? 0, icon: XCircle },
    { label: 'Verified Fees Collected', value: `₹${summary?.verified_revenue_inr ?? 0}`, icon: CreditCard },
    { label: 'Credentials Generated', value: credsGenerated, icon: KeyRound },
    {
      label: 'Creds Sent / Failed',
      value: `${emailsSent} / ${emailsFailed}`,
      icon: Mail,
      highlight: emailsFailed > 0,
    },
    { label: 'Platform Provisioned', value: `${provisioned} / ${credsGenerated}`, icon: CheckCircle2 },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-orbitron text-xl font-bold text-white">Dashboard Overview</h2>
          <p className="text-xs text-[#BCAEFF]">
            Aggregated server-side operational summary across teams, payments, Drive documents, and team-leader email delivery.
          </p>
        </div>

        {registrationState && (
          <div className="admin-panel flex flex-wrap items-center gap-3 rounded-2xl px-4 py-2.5 text-xs">
            <div>
              <div className="font-mono text-[10px] uppercase text-[#BCAEFF]">
                Capacity: {activeParticipants.toLocaleString()} /{' '}
                {MAX_PARTICIPANT_CAPACITY.toLocaleString()} ({remainingSlots.toLocaleString()} left)
              </div>
              <div className="font-semibold text-white">
                Public Portal:{' '}
                <span className={isOpen ? 'text-emerald-300' : 'text-rose-300'}>
                  {registrationState.status_label} · {labels(registrationState.schedule).registration}
                </span>
                {registrationState.closure_reason !== 'open' && (
                  <span className="ml-1.5 font-mono text-[10px] font-normal text-[#BCAEFF]">
                    ({registrationState.closure_reason})
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              disabled title="Registration locked until gateway verification"
              onClick={onToggleRegistration}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 font-orbitron text-[11px] font-bold uppercase text-white transition disabled:opacity-50 ${
                isOpen
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              <Power className="h-3.5 w-3.5" />
              {togglingRegistration
                ? 'Updating...'
                : isOpen
                  ? 'Close Registration'
                  : 'Open Registration'}
            </button>
          </div>
        )}
      </div>

      {!outgoingEmailsEnabled && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <span>
            <strong>Delivery paused:</strong> Outgoing emails are currently paused — team-leader emails queue safely without sending until the mail worker is commissioned.
          </span>
          <Link to="/k3nsh1n/emails" className="font-bold text-[#FF9FCA] hover:underline">
            Configure Email Switch →
          </Link>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.label}
              className={`admin-panel rounded-xl p-4 ${c.highlight ? 'border-[#FF9FCA]/60' : ''}`}
            >
              <div className="flex items-center justify-between text-[#BCAEFF]">
                <span className="text-[11px] font-semibold uppercase tracking-wider">{c.label}</span>
                <Icon className="h-4 w-4 text-[#FF9FCA]" />
              </div>
              <div className="mt-2 font-orbitron text-2xl font-bold text-white">{c.value}</div>
            </div>
          );
        })}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="admin-panel rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-orbitron text-sm font-bold text-white">Recent Registrations</h3>
            <Link to="/k3nsh1n/teams" className="text-xs font-semibold text-[#FF9FCA] hover:underline">
              View All Teams →
            </Link>
          </div>
          <div className="mt-4 space-y-2.5 text-xs">
            {recentTeams.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setInspectTeamId(t.id)}
                className="flex w-full items-center justify-between rounded-xl border border-[#8B75FF]/15 bg-[#090814]/70 px-3.5 py-2.5 text-left transition hover:border-[#FF9FCA]/45"
              >
                <div>
                  <div className="font-semibold text-white">
                    {t.team_name}{' '}
                    <span className="font-mono text-[11px] text-[#FF9FCA]">
                      ({t.registration_reference})
                    </span>
                  </div>
                  <div className="text-[#BCAEFF]">
                    {t.team_category.toUpperCase()} · Leader: {t.leader_name} · {t.team_size} member(s) · ₹{t.expected_amount_inr}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <StatusBadge status={t.registration_status} />
                  <StatusBadge status={t.payment_status} />
                </div>
              </button>
            ))}
            {recentTeams.length === 0 && (
              <div className="py-6 text-center text-[#BCAEFF]/70">No registrations recorded yet.</div>
            )}
          </div>
        </div>

        <div className="admin-panel rounded-2xl p-5">
          <h3 className="font-orbitron text-sm font-bold text-white">Pending Operational Actions</h3>
          <div className="mt-4 space-y-3 text-xs">
            <Link
              to="/k3nsh1n/payments"
              className="flex items-center justify-between rounded-xl border border-[#8B75FF]/20 bg-[#090814]/70 p-3.5 hover:border-[#FF9FCA]/50"
            >
              <span className="flex items-center gap-2.5">
                <AlertCircle className="h-4 w-4 text-amber-300" />
                <span>Teams awaiting payment verification</span>
              </span>
              <span className="font-orbitron font-bold text-white">{pendingPayments}</span>
            </Link>
            <Link
              to="/k3nsh1n/documents"
              className="flex items-center justify-between rounded-xl border border-[#8B75FF]/20 bg-[#090814]/70 p-3.5 hover:border-[#FF9FCA]/50"
            >
              <span className="flex items-center gap-2.5">
                <FolderLock className="h-4 w-4 text-[#FF9FCA]" />
                <span>Teams with incomplete/failed uploads</span>
              </span>
              <span className="font-orbitron font-bold text-white">{failedUploads}</span>
            </Link>
            <Link
              to="/k3nsh1n/credentials"
              className="flex items-center justify-between rounded-xl border border-[#8B75FF]/20 bg-[#090814]/70 p-3.5 hover:border-[#FF9FCA]/50"
            >
              <span className="flex items-center gap-2.5">
                <KeyRound className="h-4 w-4 text-[#8B75FF]" />
                <span>Credentials pending CTF platform provisioning</span>
              </span>
              <span className="font-orbitron font-bold text-white">
                {Math.max(0, credsGenerated - provisioned)}
              </span>
            </Link>
            <Link
              to="/k3nsh1n/emails"
              className="flex items-center justify-between rounded-xl border border-[#8B75FF]/20 bg-[#090814]/70 p-3.5 hover:border-[#FF9FCA]/50"
            >
              <span className="flex items-center gap-2.5">
                <Mail className="h-4 w-4 text-rose-300" />
                <span>Failed email deliveries</span>
              </span>
              <span className="font-orbitron font-bold text-white">{emailsFailed}</span>
            </Link>
          </div>
        </div>
      </div>

      <TeamDetailModal
        teamId={inspectTeamId}
        onClose={() => setInspectTeamId(null)}
        onUpdated={onReload}
        onNotice={onNotice}
      />
    </div>
  );
}
