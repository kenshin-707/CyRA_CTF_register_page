import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  Search,
  XCircle,
} from 'lucide-react';
import type { PaymentStatus, TeamCategory, TeamRecord } from '../../lib/types';
import { StatusBadge } from '../components/StatusBadge';
import { TeamDetailModal } from '../components/TeamDetailModal';
import {
  confirmTeamPayment,
  fetchPaginatedTeams,
  reviewTeamPaymentAndRegistration,
} from '../services/adminService';

export function PaymentsModule({
  refreshKey,
  onReload,
  onNotice,
}: {
  refreshKey: number;
  onReload: () => Promise<void>;
  onNotice: (type: 'ok' | 'err', text: string) => void;
}) {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | TeamCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('pending_verification');
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [teams, setTeams] = useState<TeamRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const loadTeams = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchPaginatedTeams({
        category: categoryFilter === 'all' ? undefined : categoryFilter,
        paymentStatus: statusFilter === 'all' ? undefined : statusFilter,
        search: debouncedSearch || undefined,
        page,
        pageSize,
      });
      setTeams(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Failed to load payment queue');
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, statusFilter, debouncedSearch, page, onNotice]);

  useEffect(() => {
    void loadTeams();
  }, [loadTeams, refreshKey]);

  const handleConfirmPayment = async (team: TeamRecord) => {
    setBusyId(team.id);
    try {
      const res = await confirmTeamPayment(team.id, 'Confirmed in Payment Verification Queue');
      const emailMsg = res.email.sentImmediately
        ? 'Team credentials emailed to leader.'
        : res.email.outgoingEmailsEnabled
          ? 'Leader email queued.'
          : 'Leader email queued (outgoing emails paused for testing).';
      onNotice(
        'ok',
        `${team.registration_reference} payment confirmed (${res.credentials_generated} credential(s) generated). ${emailMsg}`
      );
      await Promise.all([loadTeams(), onReload()]);
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Payment confirmation failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (team: TeamRecord) => {
    setBusyId(team.id);
    try {
      await reviewTeamPaymentAndRegistration({
        teamId: team.id,
        paymentStatus: 'rejected',
        registrationStatus: 'rejected',
        notes: 'Rejected in Payment Verification Queue',
      });
      onNotice('ok', `${team.registration_reference} payment marked rejected.`);
      await Promise.all([loadTeams(), onReload()]);
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Rejection failed');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-orbitron text-xl font-bold text-white">Payment Verification (Stage 2)</h2>
          <p className="text-xs text-[#BCAEFF]">
            Team-based finance verification ({total} team(s)). Confirming payment releases encrypted credentials ONCE and queues the consolidated email exclusively to the team leader.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2.5">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#BCAEFF]/60" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by team, leader, ref, or 12-digit transaction ID..."
            className="admin-input pl-9"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value as 'all' | TeamCategory);
            setPage(1);
          }}
          className="rounded-xl border border-[#8B75FF]/30 bg-[#090814] px-3 py-2 text-xs text-white"
        >
          <option value="all">All Categories</option>
          <option value="internal">Internal Only</option>
          <option value="external">External Only</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as 'all' | PaymentStatus);
            setPage(1);
          }}
          className="rounded-xl border border-[#8B75FF]/30 bg-[#090814] px-3 py-2 text-xs text-white"
        >
          <option value="pending_verification">Pending Verification</option>
          <option value="approved">Verified / Approved</option>
          <option value="rejected">Rejected</option>
          <option value="all">All Payments</option>
        </select>
      </div>

      <div className="admin-panel overflow-x-auto rounded-2xl">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#8B75FF]/20 text-[11px] uppercase tracking-wider text-[#BCAEFF]">
              <th className="p-3.5">Team / Ref</th>
              <th className="p-3.5">Team Leader</th>
              <th className="p-3.5">Transaction ID</th>
              <th className="p-3.5">Expected Amount</th>
              <th className="p-3.5">Registered</th>
              <th className="p-3.5">Payment Status</th>
              <th className="p-3.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#8B75FF]/15">
            {loading ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-[#BCAEFF]">
                  <Loader2 className="mr-2 inline h-4 w-4 animate-spin text-[#FF9FCA]" />
                  Loading payment queue...
                </td>
              </tr>
            ) : (
              teams.map((team) => (
                <tr key={team.id} className="hover:bg-[#090814]/50">
                  <td className="p-3.5">
                    <div className="font-semibold text-white">
                      {team.team_name}{' '}
                      <span className="font-mono text-[11px] uppercase text-[#BCAEFF]">
                        ({team.team_category})
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-[#FF9FCA]">
                      {team.registration_reference}
                    </div>
                  </td>
                  <td className="p-3.5">
                    <div className="text-white">{team.leader_name}</div>
                    <div className="text-[11px] text-[#BCAEFF]">{team.leader_email}</div>
                  </td>
                  <td className="p-3.5 font-mono text-white">{team.transaction_id}</td>
                  <td className="p-3.5">
                    <strong>₹{team.expected_amount_inr}</strong>{' '}
                    <span className="text-[#BCAEFF]">({team.team_size} × ₹{team.expected_amount_inr / team.team_size})</span>
                  </td>
                  <td className="p-3.5 font-mono text-[11px] text-[#BCAEFF]">
                    {new Date(team.created_at).toLocaleDateString('en-IN', {timeZone:'Asia/Kolkata'})}
                  </td>
                  <td className="p-3.5">
                    <StatusBadge status={team.payment_status} />
                  </td>
                  <td className="p-3.5 text-right">
                    <div className="inline-flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedTeamId(team.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#8B75FF]/35 px-2.5 py-1.5 text-[11px] font-semibold text-[#BCAEFF] hover:border-[#FF9FCA] hover:text-white"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Inspect
                      </button>
                      <button
                        type="button"
                        disabled={busyId === team.id || team.payment_status === 'approved' ||
                      !['submitted', 'payment_pending', 'payment_verified'].includes(String(team.upload_status))}
                        onClick={() => void handleConfirmPayment(team)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {team.payment_status === 'approved' ? 'Confirmed' : 'Confirm Payment'}
                      </button>
                      {team.payment_status !== 'rejected' && (
                        <button
                          type="button"
                          disabled={busyId === team.id}
                          onClick={() => void handleReject(team)}
                          className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
            {!loading && teams.length === 0 && (
              <tr>
                <td colSpan={7} className="p-8 text-center text-[#BCAEFF]">
                  No teams matching this payment filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-xs text-[#BCAEFF]">
        <div>
          Page <strong className="text-white">{page}</strong> of{' '}
          <strong className="text-white">{totalPages}</strong> ({total} team(s))
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 rounded-lg border border-[#8B75FF]/30 px-3 py-1.5 hover:border-[#FF9FCA] disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Previous
          </button>
          <button
            type="button"
            disabled={page >= totalPages || loading}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex items-center gap-1 rounded-lg border border-[#8B75FF]/30 px-3 py-1.5 hover:border-[#FF9FCA] disabled:opacity-40"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <TeamDetailModal
        teamId={selectedTeamId}
        onClose={() => setSelectedTeamId(null)}
        onUpdated={async () => {
          await Promise.all([loadTeams(), onReload()]);
        }}
        onNotice={onNotice}
      />
    </div>
  );
}
