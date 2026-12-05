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
import type { CredentialStatusRecord, TeamRecord } from '../../lib/types';
import { StatusBadge } from '../components/StatusBadge';

export function OverviewModule({
  teams,
  credentials,
  registrationOpen,
  togglingRegistration,
  onToggleRegistration,
}: {
  teams: TeamRecord[];
  credentials: CredentialStatusRecord[];
  registrationOpen: boolean | null;
  togglingRegistration: boolean;
  onToggleRegistration: () => void;
}) {
  const activeTeams = teams.filter((t) => t.registration_status !== 'rejected');
  const activeParticipants = activeTeams.reduce((s, t) => s + t.team_size, 0);
  const remainingSlots = Math.max(0, MAX_PARTICIPANT_CAPACITY - activeParticipants);
  const totalTeams = teams.length;
  const totalParticipants = teams.reduce((s, t) => s + t.team_size, 0);
  const internalTeams = teams.filter((t) => t.team_category === 'internal').length;
  const externalTeams = teams.filter((t) => t.team_category === 'external').length;
  const pendingPayments = teams.filter((t) => t.payment_status === 'pending_verification').length;
  const approvedRegs = teams.filter((t) => t.registration_status === 'approved').length;
  const rejectedRegs = teams.filter((t) => t.registration_status === 'rejected').length;
  const failedUploads = teams.filter((t) => t.upload_status === 'upload_failed').length;
  const credsGenerated = credentials.filter((c) => c.credential_status === 'credentials_generated').length;
  const emailsSent = credentials.filter((c) => c.email_delivery_status === 'email_sent').length;
  const emailsFailed = credentials.filter((c) => c.email_delivery_status === 'email_failed').length;
  const provisioned = credentials.filter(
    (c) => c.platform_provisioning_status === 'platform_account_provisioned'
  ).length;
  const verifiedRevenue = teams
    .filter((t) => t.payment_status === 'approved')
    .reduce((s, t) => s + t.expected_amount_inr, 0);

  const cards = [
    { label: 'Total Teams', value: totalTeams, icon: Users },
    { label: 'Total Participants', value: totalParticipants, icon: Users },
    { label: 'Internal / External', value: `${internalTeams} / ${externalTeams}`, icon: Users },
    { label: 'Pending Payments', value: pendingPayments, icon: CreditCard, highlight: pendingPayments > 0 },
    { label: 'Approved Registrations', value: approvedRegs, icon: CheckCircle2 },
    { label: 'Rejected Registrations', value: rejectedRegs, icon: XCircle },
    { label: 'Verified Fees Collected', value: `₹${verifiedRevenue}`, icon: CreditCard },
    { label: 'Credentials Generated', value: credsGenerated, icon: KeyRound },
    { label: 'Emails Sent / Failed', value: `${emailsSent} / ${emailsFailed}`, icon: Mail, highlight: emailsFailed > 0 },
    { label: 'Platform Provisioned', value: `${provisioned} / ${credsGenerated}`, icon: CheckCircle2 },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-orbitron text-xl font-bold text-white">Dashboard Overview</h2>
          <p className="text-xs text-[#BCAEFF]">
            Live operational summary across Supabase registrations, Google Drive documents, credentials, and Resend delivery.
          </p>
        </div>

        {registrationOpen !== null && (
          <div className="admin-panel flex items-center gap-3 rounded-2xl px-4 py-2.5 text-xs">
            <div>
              <div className="font-mono text-[10px] uppercase text-[#BCAEFF]">
                Capacity: {activeParticipants.toLocaleString()} / {MAX_PARTICIPANT_CAPACITY.toLocaleString()} ({remainingSlots.toLocaleString()} left)
              </div>
              <div className="font-semibold text-white">
                Public Portal:{' '}
                <span className={registrationOpen ? 'text-emerald-300' : 'text-rose-300'}>
                  {registrationOpen ? 'OPEN' : 'CLOSED'}
                </span>
              </div>
            </div>
            <button
              type="button"
              disabled={togglingRegistration}
              onClick={onToggleRegistration}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 font-orbitron text-[11px] font-bold uppercase text-white transition disabled:opacity-50 ${
                registrationOpen
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              <Power className="h-3.5 w-3.5" />
              {togglingRegistration
                ? 'Updating...'
                : registrationOpen
                  ? 'Close Registration'
                  : 'Open Registration'}
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.label}
              className={`admin-panel rounded-xl p-4 ${
                c.highlight ? 'border-[#FF9FCA]/60' : ''
              }`}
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
              View All →
            </Link>
          </div>
          <div className="mt-4 space-y-2.5 text-xs">
            {teams.slice(0, 6).map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between rounded-xl border border-[#8B75FF]/15 bg-[#090814]/70 px-3.5 py-2.5"
              >
                <div>
                  <div className="font-semibold text-white">
                    {t.team_name}{' '}
                    <span className="font-mono text-[11px] text-[#FF9FCA]">({t.registration_reference})</span>
                  </div>
                  <div className="text-[#BCAEFF]">
                    {t.team_category.toUpperCase()} · {t.team_size} member(s) · ₹{t.expected_amount_inr}
                  </div>
                </div>
                <StatusBadge status={t.registration_status} />
              </div>
            ))}
            {teams.length === 0 && (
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
                <span>Payments awaiting verification</span>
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
              <span className="font-orbitron font-bold text-white">{credsGenerated - provisioned}</span>
            </Link>
            <Link
              to="/k3nsh1n/emails"
              className="flex items-center justify-between rounded-xl border border-[#8B75FF]/20 bg-[#090814]/70 p-3.5 hover:border-[#FF9FCA]/50"
            >
              <span className="flex items-center gap-2.5">
                <Mail className="h-4 w-4 text-rose-300" />
                <span>Failed credential email deliveries</span>
              </span>
              <span className="font-orbitron font-bold text-white">{emailsFailed}</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
