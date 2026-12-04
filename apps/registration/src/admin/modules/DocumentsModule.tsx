import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  FolderLock,
  Loader2,
  RefreshCw,
  Search,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import type {
  DocumentVerificationStatus,
  RegistrationDocumentRecord,
  TeamRecord,
} from '../../lib/types';
import { DocumentPreviewModal } from '../components/DocumentPreviewModal';
import { StatusBadge } from '../components/StatusBadge';
import {
  downloadProtectedDocument,
  replaceDocument,
  verifyDocument,
} from '../services/adminService';

export function DocumentsModule({
  teams,
  onReload,
  onNotice,
}: {
  teams: TeamRecord[];
  onReload: () => Promise<void>;
  onNotice: (type: 'ok' | 'err', text: string) => void;
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'college_id' | 'payment_proof' | 'additional_document'>('all');
  const [verifyFilter, setVerifyFilter] = useState<'all' | DocumentVerificationStatus>('all');
  const [onlyMissing, setOnlyMissing] = useState(false);

  const [previewDoc, setPreviewDoc] = useState<{ id: string; title: string } | null>(null);
  const [replaceTarget, setReplaceTarget] = useState<RegistrationDocumentRecord | null>(null);
  const [replaceFile, setReplaceFile] = useState<File | null>(null);
  const [replaceReason, setReplaceReason] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const missingSummary = useMemo(() => {
    const missingTeams: Array<{ team: TeamRecord; missingLabels: string[] }> = [];
    for (const team of teams) {
      const docs = (team.registration_documents ?? []).filter((d) => d.upload_status === 'uploaded');
      const labels: string[] = [];
      if (!docs.some((d) => d.document_type === 'payment_proof')) {
        labels.push('Payment Proof');
      }
      for (const p of team.participants ?? []) {
        if (!docs.some((d) => d.document_type === 'college_id' && d.participant_id === p.id)) {
          labels.push(`College ID (${p.full_name})`);
        }
      }
      if (labels.length > 0) {
        missingTeams.push({ team, missingLabels: labels });
      }
    }
    return missingTeams;
  }, [teams]);

  const missingTeamIds = useMemo(() => new Set(missingSummary.map((m) => m.team.id)), [missingSummary]);

  const filteredTeams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return teams.filter((t) => {
      if (onlyMissing && !missingTeamIds.has(t.id)) return false;
      if (!q) return true;
      return (
        t.team_name.toLowerCase().includes(q) ||
        t.registration_reference.toLowerCase().includes(q) ||
        t.college_name.toLowerCase().includes(q) ||
        (t.participants ?? []).some(
          (p) =>
            p.full_name.toLowerCase().includes(q) ||
            p.ctf_username.toLowerCase().includes(q)
        )
      );
    });
  }, [teams, searchQuery, onlyMissing, missingTeamIds]);

  const handleVerifyDoc = async (docId: string, status: DocumentVerificationStatus) => {
    setBusyId(docId);
    try {
      await verifyDocument({ documentId: docId, status });
      onNotice('ok', `Document verification status updated to ${status}.`);
      await onReload();
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Verification update failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleReplaceSubmit = async () => {
    if (!replaceTarget || !replaceFile || replaceReason.trim().length < 3) {
      onNotice('err', 'Select a replacement file and provide an audit reason (min 3 characters).');
      return;
    }
    setBusyId(replaceTarget.id);
    try {
      await replaceDocument({
        documentId: replaceTarget.id,
        file: replaceFile,
        reason: replaceReason.trim(),
      });
      onNotice('ok', `Replaced ${replaceTarget.storage_file_name} in private Google Drive vault.`);
      setReplaceTarget(null);
      setReplaceFile(null);
      setReplaceReason('');
      await onReload();
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Document replacement failed');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-orbitron text-xl font-bold text-white">Document Vault (Google Drive)</h2>
          <p className="text-xs text-[#BCAEFF]">
            Inspect, verify, download, or audit-replace private participant College IDs and payment receipts grouped by team.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void onReload()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#8B75FF]/35 px-3.5 py-2 text-xs font-semibold text-[#BCAEFF] hover:border-[#FF9FCA] hover:text-[#FF9FCA]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Vault Metadata
        </button>
      </div>

      {missingSummary.length > 0 && (
        <div className="admin-panel rounded-2xl border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 text-amber-300" />
              <span>
                {missingSummary.length} team(s) have missing or incomplete Google Drive uploads.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setOnlyMissing((v) => !v)}
              className="rounded-lg border border-amber-400/40 bg-amber-500/20 px-3 py-1 text-[11px] font-bold uppercase text-amber-100"
            >
              {onlyMissing ? 'Show All Teams' : 'Filter Missing Docs Only'}
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2.5">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#BCAEFF]/60" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by team name, ref, participant, username..."
            className="admin-input pl-9"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)}
          className="rounded-xl border border-[#8B75FF]/30 bg-[#090814] px-3 py-2 text-xs text-white"
        >
          <option value="all">All Document Types</option>
          <option value="college_id">College IDs</option>
          <option value="payment_proof">Payment Proofs</option>
          <option value="additional_document">Additional Documents</option>
        </select>
        <select
          value={verifyFilter}
          onChange={(e) => setVerifyFilter(e.target.value as typeof verifyFilter)}
          className="rounded-xl border border-[#8B75FF]/30 bg-[#090814] px-3 py-2 text-xs text-white"
        >
          <option value="all">All Verification States</option>
          <option value="pending">Pending Verification</option>
          <option value="verified">Verified</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      <div className="space-y-4">
        {filteredTeams.map((team) => {
          const allDocs = (team.registration_documents ?? []).filter((d) => {
            if (typeFilter !== 'all' && d.document_type !== typeFilter) return false;
            if (verifyFilter !== 'all' && d.verification_status !== verifyFilter) return false;
            return true;
          });
          const missing = missingSummary.find((m) => m.team.id === team.id);

          return (
            <div key={team.id} className="admin-panel rounded-2xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#8B75FF]/20 pb-3">
                <div>
                  <div className="flex items-center gap-2 font-mono text-xs text-[#FF9FCA]">
                    <FolderLock className="h-3.5 w-3.5" />
                    <span>{team.registration_reference}</span>
                    <span>·</span>
                    <span className="uppercase">{team.team_category}</span>
                  </div>
                  <h3 className="mt-0.5 font-orbitron text-base font-bold text-white">
                    {team.team_name}{' '}
                    <span className="text-xs font-normal text-[#BCAEFF]">({team.college_name})</span>
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={team.upload_status ?? 'submitted'} />
                  <StatusBadge status={team.payment_status} />
                  <StatusBadge status={team.registration_status} />
                </div>
              </div>

              {missing && (
                <div className="mt-3 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  Missing uploads: {missing.missingLabels.join(', ')}
                </div>
              )}

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#8B75FF]/15 text-[11px] uppercase tracking-wider text-[#BCAEFF]">
                      <th className="py-2 pr-3">Type / Owner</th>
                      <th className="py-2 pr-3">Storage File / Drive ID</th>
                      <th className="py-2 pr-3">Size</th>
                      <th className="py-2 pr-3">Upload State</th>
                      <th className="py-2 pr-3">Verification</th>
                      <th className="py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#8B75FF]/10">
                    {allDocs.map((doc) => {
                      const participant = (team.participants ?? []).find(
                        (p) => p.id === doc.participant_id
                      );
                      return (
                        <tr key={doc.id}>
                          <td className="py-2.5 pr-3">
                            <div className="font-mono font-semibold text-white">{doc.document_type}</div>
                            <div className="text-[11px] text-[#BCAEFF]">
                              {participant
                                ? `${participant.full_name} (@${participant.ctf_username})`
                                : `Team Receipt · TXN ${team.transaction_id}`}
                            </div>
                          </td>
                          <td className="py-2.5 pr-3">
                            <div className="text-white">{doc.storage_file_name}</div>
                            <div className="font-mono text-[10px] text-[#BCAEFF]/75">
                              {doc.drive_file_id ? `Drive ID: ${doc.drive_file_id}` : 'Pending / No Drive ID'}
                            </div>
                            {doc.archived_drive_file_id && (
                              <div className="font-mono text-[10px] text-amber-300/80">
                                Archived previous ID: {doc.archived_drive_file_id}
                              </div>
                            )}
                            {doc.last_error && (
                              <div className="mt-0.5 text-[10px] text-rose-300">
                                Error: {doc.last_error}
                              </div>
                            )}
                            {doc.upload_status === 'replaced' && doc.notes && (
                              <div className="mt-0.5 text-[10px] text-slate-400">
                                {doc.notes}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-[#BCAEFF]">
                            {(doc.file_size / 1024).toFixed(1)} KB
                          </td>
                          <td className="py-2.5 pr-3">
                            <StatusBadge status={doc.upload_status} />
                          </td>
                          <td className="py-2.5 pr-3">
                            <StatusBadge status={doc.verification_status} />
                          </td>
                          <td className="py-2.5 text-right">
                            <div className="inline-flex flex-wrap justify-end gap-1.5">
                              {doc.drive_file_id && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPreviewDoc({
                                        id: doc.id,
                                        title: `${team.registration_reference} · ${doc.storage_file_name}`,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg bg-[#5B3DF5] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#8B75FF]"
                                  >
                                    <Eye className="h-3 w-3" />
                                    View
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void downloadProtectedDocument(doc.id)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#8B75FF]/35 px-2.5 py-1 text-[11px] font-semibold text-[#BCAEFF] hover:border-[#FF9FCA] hover:text-[#FF9FCA]"
                                  >
                                    <Download className="h-3 w-3" />
                                    Save
                                  </button>
                                </>
                              )}
                              {doc.upload_status === 'uploaded' && (
                                <>
                                  <button
                                    type="button"
                                    disabled={busyId === doc.id}
                                    onClick={() => void handleVerifyDoc(doc.id, 'verified')}
                                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600/80 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-600"
                                  >
                                    <CheckCircle2 className="h-3 w-3" />
                                    Verify
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyId === doc.id}
                                    onClick={() => void handleVerifyDoc(doc.id, 'rejected')}
                                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600/80 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-600"
                                  >
                                    <XCircle className="h-3 w-3" />
                                    Reject
                                  </button>
                                </>
                              )}
                              {(doc.upload_status === 'uploaded' || doc.upload_status === 'upload_failed') && (
                                <button
                                  type="button"
                                  onClick={() => setReplaceTarget(doc)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/20"
                                >
                                  <Upload className="h-3 w-3" />
                                  {doc.upload_status === 'upload_failed' ? 'Recover Upload' : 'Replace'}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {allDocs.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-4 text-center text-[#BCAEFF]/70">
                          No documents matching filter for this team.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}

        {filteredTeams.length === 0 && (
          <div className="admin-panel rounded-2xl p-8 text-center text-xs text-[#BCAEFF]">
            No teams matching your filters.
          </div>
        )}
      </div>

      <DocumentPreviewModal
        documentId={previewDoc?.id ?? null}
        title={previewDoc?.title}
        onClose={() => setPreviewDoc(null)}
      />

      {replaceTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="admin-panel w-full max-w-md rounded-2xl p-6">
            <div className="flex items-center justify-between border-b border-[#8B75FF]/20 pb-3">
              <h3 className="font-orbitron text-base font-bold text-white">
                Replace Private Document
              </h3>
              <button
                type="button"
                onClick={() => {
                  setReplaceTarget(null);
                  setReplaceFile(null);
                  setReplaceReason('');
                }}
              >
                <X className="h-4 w-4 text-[#BCAEFF]" />
              </button>
            </div>
            <div className="mt-4 space-y-4 text-xs">
              <div className="text-[#BCAEFF]">
                Replacing <strong>{replaceTarget.storage_file_name}</strong> ({replaceTarget.document_type}) for{' '}
                <code className="text-[#FF9FCA]">{replaceTarget.registration_reference}</code>. An immutable entry will be written to <code>admin_audit_logs</code>.
              </div>
              <div>
                <label className="block font-semibold uppercase text-[#BCAEFF]">
                  Audit Reason *
                </label>
                <input
                  type="text"
                  value={replaceReason}
                  onChange={(e) => setReplaceReason(e.target.value)}
                  placeholder="e.g. Blurry college ID re-submitted by team leader"
                  className="admin-input mt-1"
                />
              </div>
              <div>
                <label className="block font-semibold uppercase text-[#BCAEFF]">
                  Replacement File *
                </label>
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,.pdf"
                  onChange={(e) => setReplaceFile(e.target.files?.[0] ?? null)}
                  className="mt-1.5 block w-full text-xs text-[#BCAEFF]"
                />
              </div>
              <button
                type="button"
                disabled={busyId === replaceTarget.id}
                onClick={() => void handleReplaceSubmit()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#5B3DF5] py-2.5 font-orbitron text-xs font-bold uppercase text-white hover:bg-[#8B75FF] disabled:opacity-50"
              >
                {busyId === replaceTarget.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                Upload Replacement to Google Drive
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
