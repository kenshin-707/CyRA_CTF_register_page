import { freshSchema } from '../../registration/pdfMode';
import { useCallback, useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Loader2,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  PaymentStatus,
  RegistrationStatus,
  TeamCategory,
  TeamRecord,
} from '../../lib/types';
import { StatusBadge } from '../components/StatusBadge';
import { TeamDetailModal } from '../components/TeamDetailModal';
import {
  exportRegistrationsToCsv,
  fetchAllTeamsWithDetails,
  fetchPaginatedTeams,
  removeTeam,
} from '../services/adminService';

export function CategoryTeamsModule({
  category,
  refreshKey,
  onReload,
  onNotice,
}: {
  category: TeamCategory;
  refreshKey: number;
  onReload: () => Promise<void>;
  onNotice: (type: 'ok' | 'err', text: string) => void;
}) {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [regFilter, setRegFilter] = useState<'all' | RegistrationStatus>('all');
  const [payFilter, setPayFilter] = useState<'all' | PaymentStatus>('all');
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [teams, setTeams] = useState<TeamRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);

  useEffect(() => {
    setPage(1);
  }, [category]);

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
        category,
        registrationStatus: regFilter === 'all' ? undefined : regFilter,
        paymentStatus: payFilter === 'all' ? undefined : payFilter,
        search: debouncedSearch || undefined,
        page,
        pageSize,
      });
      setTeams(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : `Failed to load ${category} teams`);
    } finally {
      setLoading(false);
    }
  }, [category, regFilter, payFilter, debouncedSearch, page, onNotice]);

  useEffect(() => {
    void loadTeams();
  }, [loadTeams, refreshKey]);

  const handleRemoveTeam = async (team: TeamRecord) => {
    const confirmed = window.confirm(
      `Remove team "${team.team_name}" (${team.registration_reference}) and all ${team.team_size} member(s), credentials, and Drive documents?`
    );
    if (!confirmed) return;

    setBusyId(team.id);
    try {
      await removeTeam(team.id);
      if (selectedTeamId === team.id) setSelectedTeamId(null);
      onNotice('ok', `Removed team ${team.team_name}.`);
      await Promise.all([loadTeams(), onReload()]);
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Failed to remove team');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const all = await fetchAllTeamsWithDetails(category);
      exportRegistrationsToCsv(all, `cyra-ctf-${category}-teams`);
      onNotice('ok', `Exported ${all.length} ${category} team(s) to CSV.`);
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'CSV export failed');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-orbitron text-xl font-bold text-white">
            {category === 'internal' ? 'Internal Teams' : 'External Teams'}
          </h2>
          <p className="text-xs text-[#BCAEFF]">
            {category === 'internal'
              ? `Registered Sree Sakthi Engineering College (Internal) teams (${total}). Open any team to view its roster & IDs.`
              : `Registered inter-college External teams (${total}). Open any team to inspect members, IDs & payment status.`}
          </p>
        </div>

        <button
          type="button"
          disabled={exporting}
          onClick={() => void handleExportCsv()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#8B75FF]/35 px-3.5 py-2 text-xs font-semibold text-[#BCAEFF] hover:border-[#FF9FCA] hover:text-[#FF9FCA] disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5" />
          Export {category} CSV
        </button>
      </div>

      <div className="flex flex-wrap gap-2.5">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#BCAEFF]/60" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={`Search ${category} teams by team name, leader, ref, or college...`}
            className="admin-input pl-9"
          />
        </div>
        <select
          value={regFilter}
          onChange={(e) => {
            setRegFilter(e.target.value as 'all' | RegistrationStatus);
            setPage(1);
          }}
          className="rounded-xl border border-[#8B75FF]/30 bg-[#090814] px-3 py-2 text-xs text-white"
        >
          <option value="all">All Reg Statuses</option>
          <option value="pending_verification">Pending Review</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>
        <select
          value={payFilter}
          onChange={(e) => {
            setPayFilter(e.target.value as 'all' | PaymentStatus);
            setPage(1);
          }}
          className="rounded-xl border border-[#8B75FF]/30 bg-[#090814] px-3 py-2 text-xs text-white"
        >
          <option value="all">All Payment Statuses</option>
          <option value="pending_verification">Payment Pending</option>
          <option value="approved">Payment Verified</option>
          <option value="rejected">Payment Rejected</option>
        </select>
      </div>

      <div className="admin-panel overflow-x-auto rounded-2xl">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#8B75FF]/20 text-[11px] uppercase tracking-wider text-[#BCAEFF]">
              <th className="p-3.5">Team Name</th>
              <th className="p-3.5">Category</th>
              <th className="p-3.5">Team Leader</th>
              <th className="p-3.5">Participants</th>
              <th className="p-3.5">Registered</th>
              <th className="p-3.5">Registration</th>
              <th className="p-3.5">Payment</th>
              <th className="p-3.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#8B75FF]/15">
            {loading ? (
              <tr>
                <td colSpan={8} className="p-8 text-center text-[#BCAEFF]">
                  <Loader2 className="mr-2 inline h-4 w-4 animate-spin text-[#FF9FCA]" />
                  Loading {category} teams...
                </td>
              </tr>
            ) : (
              teams.map((t) => (
                <tr key={t.id} className="hover:bg-[#090814]/50">
                  <td className="p-3.5">
                    <div className="font-semibold text-white">{t.team_name}</div>
                    <div className="font-mono text-[11px] text-[#FF9FCA]">
                      {t.registration_reference}
                    </div>
                    <div className="text-[11px] text-[#BCAEFF]">{t.college_name}</div>
                  </td>
                  <td className="p-3.5 font-mono uppercase">{t.team_category}</td>
                  <td className="p-3.5">
                    <div className="text-white">{t.leader_name}</div>
                    <div className="text-[11px] text-[#BCAEFF]">{t.leader_email}</div>
                  </td>
                  <td className="p-3.5 font-mono">
                    {t.team_size} member(s)
                  </td>
                  <td className="p-3.5 font-mono text-[11px] text-[#BCAEFF]">
                    {new Date(t.created_at).toLocaleDateString('en-IN', {timeZone:'Asia/Kolkata'})}
                  </td>
                  <td className="p-3.5">
                    <StatusBadge status={t.registration_status} />
                  </td>
                  <td className="p-3.5">
                    <StatusBadge status={t.payment_status} />
                  </td>
                  <td className="p-3.5 text-right">
                    <div className="inline-flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedTeamId(t.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#5B3DF5] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#8B75FF]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Inspect
                      </button>
                      {!freshSchema && (<button
                        type="button"
                        disabled={busyId === t.id}
                        onClick={() => void handleRemoveTeam(t)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>)}
                    </div>
                  </td>
                </tr>
              ))
            )}
            {!loading && teams.length === 0 && (
              <tr>
                <td colSpan={8} className="p-8 text-center text-[#BCAEFF]">
                  No {category} teams registered yet.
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
