import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  History,
  Search,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  PaymentRecord,
  PaymentStatus,
  RegistrationDocumentRecord,
  RegistrationHistoryRecord,
  RegistrationStatus,
  TeamCategory,
  TeamRecord,
} from '../../lib/types';
import { DocumentPreviewModal } from '../components/DocumentPreviewModal';
import { StatusBadge } from '../components/StatusBadge';
import {
  exportRegistrationsToCsv,
  exportRegistrationsToExcel,
  fetchRegistrationHistory,
  removeParticipant,
  removeTeam,
  reviewTeamPaymentAndRegistration,
} from '../services/adminService';

export function RegistrationsModule({
  teams,
  onReload,
  onNotice,
}: {
  teams: TeamRecord[];
  onReload: () => Promise<void>;
  onNotice: (type: 'ok' | 'err', text: string) => void;
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | TeamCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | RegistrationStatus>('all');
  const [selectedTeam, setSelectedTeam] = useState<TeamRecord | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [history, setHistory] = useState<RegistrationHistoryRecord[]>([]);
  const [previewDoc, setPreviewDoc] = useState<{ id: string; title: string } | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [busy, setBusy] = useState(false);

  const filteredTeams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return teams.filter((t) => {
      if (categoryFilter !== 'all' && t.team_category !== categoryFilter) return false;
      if (statusFilter !== 'all' && t.registration_status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.team_name.toLowerCase().includes(q) ||
        t.registration_reference.toLowerCase().includes(q) ||
        t.college_name.toLowerCase().includes(q) ||
        t.transaction_id.toLowerCase().includes(q) ||
        t.leader_email.toLowerCase().includes(q) ||
        (t.participants ?? []).some(
          (p) =>
            p.full_name.toLowerCase().includes(q) ||
            p.ctf_username.toLowerCase().includes(q) ||
            p.email.toLowerCase().includes(q)
        )
      );
    });
  }, [teams, searchQuery, categoryFilter, statusFilter]);

  const openReview = async (team: TeamRecord) => {
    setSelectedTeam(team);
    setReviewNotes(team.review_notes ?? '');
    setLoadingHistory(true);
    try {
      const hist = await fetchRegistrationHistory(team.id);
      setHistory(hist);
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Unable to load registration history');
    } finally {
      setLoadingHistory(false);
    }
  };

  const applyDecision = async (paymentStatus: PaymentStatus, registrationStatus: RegistrationStatus) => {
    if (!selectedTeam) return;
    setBusy(true);
    try {
      await reviewTeamPaymentAndRegistration({
        teamId: selectedTeam.id,
        paymentStatus,
        registrationStatus,
        notes: reviewNotes,
      });
      onNotice('ok', `Updated ${selectedTeam.registration_reference} (${registrationStatus}).`);
      setSelectedTeam(null);
      await onReload();
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Decision update failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveTeam = async (team: TeamRecord) => {
    const confirmed = window.confirm(
      `Remove team "${team.team_name}" (${team.registration_reference})?\n\nThis will permanently delete the team, all ${team.team_size} participant(s), credentials, payment record, and Google Drive photos.`
    );
    if (!confirmed) return;

    setBusy(true);
    try {
      const res = await removeTeam(team.id);
      if (selectedTeam?.id === team.id) {
        setSelectedTeam(null);
      }
      if (res.driveCleanupWarning) {
        onNotice(
          'ok',
          `Removed team ${team.team_name} from database (${res.driveCleanupWarning}).`
        );
      } else {
        onNotice(
          'ok',
          `Removed team ${team.team_name} and trashed ${res.trashedDriveFiles} Drive file(s) / ${res.trashedDriveFolders} folder(s).`
        );
      }
      await onReload();
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Failed to remove team');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveParticipant = async (team: TeamRecord, participantId: string, fullName: string) => {
    const isLast = (team.participants?.length ?? team.team_size) <= 1;
    const confirmed = window.confirm(
      isLast
        ? `Remove ${fullName}? Since they are the only member of "${team.team_name}", this will delete the entire team, payment record, and all Drive photos.`
        : `Remove participant ${fullName} from team "${team.team_name}"?\n\nThis will permanently delete their participant data, CTF credentials, and College ID photo.`
    );
    if (!confirmed) return;

    setBusy(true);
    try {
      const res = await removeParticipant(participantId);
      setSelectedTeam(null);
      if (res.driveCleanupWarning) {
        onNotice('ok', `Removed ${fullName} from database (${res.driveCleanupWarning}).`);
      } else {
        onNotice(
          'ok',
          `Removed ${fullName}${res.teamDeleted ? ' and team' : ''} (trashed ${res.trashedDriveFiles} Drive file(s)).`
        );
      }
      await onReload();
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Failed to remove participant');
    } finally {
      setBusy(false);
    }
  };

  const findActiveDoc = (
    team: TeamRecord,
    type: 'payment_proof' | 'college_id',
    participantId?: string
  ): RegistrationDocumentRecord | undefined => {
    return (team.registration_documents ?? []).find(
      (d) =>
        d.document_type === type &&
        d.upload_status === 'uploaded' &&
        (participantId ? d.participant_id === participantId : true)
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-orbitron text-xl font-bold text-white">Team Registrations</h2>
          <p className="text-xs text-[#BCAEFF]">
            Search, inspect college IDs &amp; receipts from private Google Drive storage, review history, and export rosters.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => exportRegistrationsToCsv(filteredTeams)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#8B75FF]/35 px-3.5 py-2 text-xs font-semibold text-[#BCAEFF] hover:border-[#FF9FCA] hover:text-[#FF9FCA]"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV (No Passwords)
          </button>
          <button
            type="button"
            onClick={() => void exportRegistrationsToExcel(filteredTeams)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#8B75FF]/35 px-3.5 py-2 text-xs font-semibold text-[#BCAEFF] hover:border-[#FF9FCA] hover:text-[#FF9FCA]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export Excel (.xlsx)
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2.5">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#BCAEFF]/60" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search team, ref, TXN ID, college, CTF username..."
            className="admin-input pl-9"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'all' | TeamCategory)}
          className="rounded-xl border border-[#8B75FF]/30 bg-[#090814] px-3 py-2 text-xs text-white"
        >
          <option value="all">All Categories</option>
          <option value="internal">Internal Only</option>
          <option value="external">External Only</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | RegistrationStatus)}
          className="rounded-xl border border-[#8B75FF]/30 bg-[#090814] px-3 py-2 text-xs text-white"
        >
          <option value="all">All Statuses</option>
          <option value="pending_verification">Pending Verification</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      <div className="admin-panel overflow-x-auto rounded-2xl">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#8B75FF]/20 text-[11px] uppercase tracking-wider text-[#BCAEFF]">
              <th className="p-3.5">Ref</th>
              <th className="p-3.5">Team / College</th>
              <th className="p-3.5">Category</th>
              <th className="p-3.5">Size / Fee</th>
              <th className="p-3.5">Upload</th>
              <th className="p-3.5">Payment</th>
              <th className="p-3.5">Registration</th>
              <th className="p-3.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#8B75FF]/15">
            {filteredTeams.map((team) => (
              <tr key={team.id} className="hover:bg-[#090814]/50">
                <td className="p-3.5 font-mono font-semibold text-[#FF9FCA]">{team.registration_reference}</td>
                <td className="p-3.5">
                  <div className="font-semibold text-white">{team.team_name}</div>
                  <div className="text-[11px] text-[#BCAEFF]">{team.college_name}</div>
                </td>
                <td className="p-3.5 font-mono uppercase">{team.team_category}</td>
                <td className="p-3.5">
                  {team.team_size} · <strong>₹{team.expected_amount_inr}</strong>
                </td>
                <td className="p-3.5"><StatusBadge status={team.upload_status ?? 'submitted'} /></td>
                <td className="p-3.5"><StatusBadge status={team.payment_status} /></td>
                <td className="p-3.5"><StatusBadge status={team.registration_status} /></td>
                <td className="p-3.5 text-right">
                  <div className="inline-flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void openReview(team)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#5B3DF5] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#8B75FF] disabled:opacity-50"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Inspect
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRemoveTeam(team)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {filteredTeams.length === 0 && (
              <tr>
                <td colSpan={8} className="p-10 text-center text-[#BCAEFF]">
                  No matching team registrations found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {selectedTeam && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="admin-panel max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl p-6">
            <div className="flex items-start justify-between gap-4 border-b border-[#8B75FF]/20 pb-4">
              <div>
                <div className="font-mono text-xs font-bold text-[#FF9FCA]">
                  {selectedTeam.registration_reference} · {selectedTeam.team_category.toUpperCase()}
                </div>
                <h3 className="font-orbitron text-xl font-bold text-white">
                  {selectedTeam.team_name} ({selectedTeam.college_name})
                </h3>
              </div>
              <button type="button" onClick={() => setSelectedTeam(null)} aria-label="Close Review">
                <X className="h-5 w-5 text-[#BCAEFF]" />
              </button>
            </div>

            <div className="mt-5 grid gap-5 md:grid-cols-2">
              <div className="space-y-3 rounded-xl border border-[#8B75FF]/20 bg-[#090814]/60 p-4 text-xs">
                <h4 className="font-orbitron text-sm font-bold text-white">Payment Verification</h4>
                <div>Transaction ID: <strong className="font-mono">{selectedTeam.transaction_id}</strong></div>
                <div>Expected Total: <strong>₹{selectedTeam.expected_amount_inr}</strong> ({selectedTeam.team_size} × ₹250)</div>
                <div>Status: <StatusBadge status={selectedTeam.payment_status} /></div>
                {(Array.isArray(selectedTeam.payments) ? selectedTeam.payments[0] : selectedTeam.payments)
                  ?.verified_at && (
                  <div className="text-[#BCAEFF]">
                    Verified:{' '}
                    {new Date(
                      (
                        (Array.isArray(selectedTeam.payments)
                          ? selectedTeam.payments[0]
                          : selectedTeam.payments) as PaymentRecord
                      ).verified_at!
                    ).toLocaleString()}
                  </div>
                )}

                {(() => {
                  const payDoc = findActiveDoc(selectedTeam, 'payment_proof');
                  return payDoc ? (
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewDoc({
                          id: payDoc.id,
                          title: `${selectedTeam.registration_reference} — Payment Proof`,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#5B3DF5]/25 px-3 py-2 font-semibold text-[#FF9FCA] hover:bg-[#5B3DF5]/40"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Preview Private Payment Proof
                    </button>
                  ) : (
                    <div className="text-rose-300">Payment proof missing in Drive metadata.</div>
                  );
                })()}
              </div>

              <div className="space-y-2.5 rounded-xl border border-[#8B75FF]/20 bg-[#090814]/60 p-4 text-xs">
                <h4 className="font-orbitron text-sm font-bold text-white">Participants &amp; College IDs</h4>
                {(selectedTeam.participants ?? []).map((p) => {
                  const idDoc = findActiveDoc(selectedTeam, 'college_id', p.id);
                  return (
                    <div key={p.id} className="rounded-lg border border-[#8B75FF]/15 bg-[#151126] p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-white">
                          {p.full_name} {p.is_leader ? '(Leader)' : ''}
                        </strong>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[#FF9FCA]">@{p.ctf_username}</span>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRemoveParticipant(selectedTeam, p.id, p.full_name)}
                            className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                          >
                            <Trash2 className="h-3 w-3" />
                            Remove
                          </button>
                        </div>
                      </div>
                      <div className="text-[#BCAEFF]">{p.email} · {p.phone_number}</div>
                      {idDoc ? (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewDoc({
                              id: idDoc.id,
                              title: `${p.full_name} (@${p.ctf_username}) — College ID`,
                            })
                          }
                          className="mt-1.5 inline-flex items-center gap-1 font-semibold text-[#8B75FF] underline hover:text-[#FF9FCA]"
                        >
                          <Eye className="h-3 w-3" />
                          Inspect College ID ({idDoc.storage_file_name})
                        </button>
                      ) : (
                        <div className="mt-1 text-rose-300">Missing College ID upload</div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-5 space-y-3 rounded-xl border border-[#8B75FF]/20 bg-[#090814]/60 p-4">
              <label className="block text-xs font-semibold uppercase text-[#BCAEFF]">Reviewer Notes</label>
              <input
                type="text"
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder="Optional audit note..."
                className="admin-input"
              />
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void applyDecision('approved', 'approved')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold uppercase text-white hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Approve Payment &amp; Registration
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void applyDecision('approved', 'pending_verification')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold uppercase text-white hover:bg-amber-700"
                >
                  <ShieldCheck className="h-4 w-4" />
                  Approve Payment Only
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void applyDecision('rejected', 'rejected')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold uppercase text-white hover:bg-rose-700"
                >
                  <XCircle className="h-4 w-4" />
                  Reject Registration
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRemoveTeam(selectedTeam)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/50 bg-rose-500/15 px-4 py-2 text-xs font-bold uppercase text-rose-200 hover:bg-rose-500/25 disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                  Remove Team &amp; Photos
                </button>
              </div>
            </div>

            <div className="mt-5">
              <div className="flex items-center gap-2 font-orbitron text-xs font-bold uppercase text-[#BCAEFF]">
                <History className="h-4 w-4" />
                Registration Audit History
              </div>
              <div className="mt-2 space-y-1.5 text-xs">
                {loadingHistory && <div className="text-[#BCAEFF]">Loading history...</div>}
                {history.map((h) => (
                  <div
                    key={h.id}
                    className="flex flex-wrap justify-between gap-2 rounded-lg border border-[#8B75FF]/15 bg-[#090814]/60 px-3 py-2"
                  >
                    <span>
                      <strong className="text-white">{h.action}</strong>: {h.notes} ({h.actor_email || 'system'})
                    </span>
                    <span className="font-mono text-[#BCAEFF]/70">{new Date(h.created_at).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <DocumentPreviewModal
        documentId={previewDoc?.id ?? null}
        title={previewDoc?.title}
        onClose={() => setPreviewDoc(null)}
      />
    </div>
  );
}
