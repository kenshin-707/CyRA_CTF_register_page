import { freshSchema } from '../../registration/pdfMode';
import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  History,
  Loader2,
  Mail,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  EmailAuditRecord,
  PaymentRecord,
  RegistrationDocumentRecord,
  RegistrationHistoryRecord,
  TeamRecord,
} from '../../lib/types';
import {
  confirmTeamPayment,
  fetchTeamDetail,
  removeParticipant,
  reviewTeamPaymentAndRegistration,
  type TeamDetailResponse,
} from '../services/adminService';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { StatusBadge } from './StatusBadge';

export function TeamDetailModal({
  teamId,
  onClose,
  onUpdated,
  onNotice,
}: {
  teamId: string | null;
  onClose: () => void;
  onUpdated: () => Promise<void> | void;
  onNotice: (type: 'ok' | 'err', text: string) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<TeamDetailResponse | null>(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{ id: string; title: string } | null>(null);

  useEffect(() => {
    if (!teamId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetchTeamDetail(teamId)
      .then((res) => {
        if (!cancelled) {
          setDetail(res);
          setNotes(res.team.review_notes ?? '');
        }
      })
      .catch((err) => {
        if (!cancelled) {
          onNotice('err', err instanceof Error ? err.message : 'Unable to load team details');
          onClose();
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [teamId, onClose, onNotice]);

  if (!teamId) return null;

  const team: TeamRecord | undefined = detail?.team;
  const payment = (
    Array.isArray(team?.payments) ? team?.payments[0] : team?.payments
  ) as PaymentRecord | undefined;
  const docs: RegistrationDocumentRecord[] = [];
  const history: RegistrationHistoryRecord[] = detail?.history ?? [];
  const emails: EmailAuditRecord[] = detail?.emails ?? [];

  const findActiveDoc = (
    type: 'payment_proof' | 'college_id',
    participantId?: string
  ): RegistrationDocumentRecord | undefined =>
    docs.find(
      (d) =>
        d.document_type === type &&
        d.upload_status === 'uploaded' &&
        (participantId ? d.participant_id === participantId : true)
    );

  const handleConfirmPayment = async () => {
    if (!team) return;
    setBusy(true);
    try {
      const res = await confirmTeamPayment(team.id, notes);
      const emailMsg = res.email.sentImmediately
        ? 'Consolidated team credentials emailed to leader.'
        : res.email.outgoingEmailsEnabled
          ? 'Credentials generated and leader email queued.'
          : 'Credentials generated & leader email queued (outgoing emails paused for testing).';
      onNotice(
        'ok',
        `${team.registration_reference} payment confirmed. Generated ${res.credentials_generated} credential(s). ${emailMsg}`
      );
      await onUpdated();
      const refreshed = await fetchTeamDetail(team.id);
      setDetail(refreshed);
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Payment confirmation failed');
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async () => {
    if (!team) return;
    setBusy(true);
    try {
      await reviewTeamPaymentAndRegistration({
        teamId: team.id,
        paymentStatus: 'rejected',
        registrationStatus: 'rejected',
        notes,
      });
      onNotice('ok', `${team.registration_reference} marked rejected.`);
      await onUpdated();
      onClose();
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Rejection failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveParticipant = async (participantId: string, fullName: string) => {
    if (!team) return;
    const isLast = (team.participants?.length ?? team.team_size) <= 1;
    const confirmed = window.confirm(
      isLast
        ? `Remove ${fullName}? Since they are the only member of "${team.team_name}", this will delete the entire team, payment record, and Drive files.`
        : `Remove participant ${fullName} from "${team.team_name}"?`
    );
    if (!confirmed) return;

    setBusy(true);
    try {
      const res = await removeParticipant(participantId);
      onNotice('ok', `Removed ${fullName}${res.teamDeleted ? ' and deleted team' : ''}.`);
      await onUpdated();
      if (res.teamDeleted) {
        onClose();
      } else {
        const refreshed = await fetchTeamDetail(team.id);
        setDetail(refreshed);
      }
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Failed to remove participant');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="admin-panel max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl p-6">
        {loading || !team ? (
          <div className="flex items-center justify-center py-16 text-xs text-[#BCAEFF]">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#FF9FCA]" />
            Loading team profile, members &amp; verification records...
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-4 border-b border-[#8B75FF]/20 pb-4">
              <div>
                <div className="font-mono text-xs font-bold text-[#FF9FCA]">
                  {team.registration_reference} · {team.team_category.toUpperCase()} · Registered{' '}
                  {new Date(team.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', timeZoneName: 'short' })}
                </div>
                <h3 className="mt-0.5 font-orbitron text-xl font-bold text-white">
                  {team.team_name}{' '}
                  <span className="text-sm font-normal text-[#BCAEFF]">({team.college_name})</span>
                </h3>
              </div>
              <button type="button" onClick={onClose} aria-label="Close Team Detail">
                <X className="h-5 w-5 text-[#BCAEFF] hover:text-white" />
              </button>
            </div>

            {/* Team & Payment Information */}
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-[#8B75FF]/20 bg-[#090814]/80 p-4 text-xs space-y-2">
                <div className="font-orbitron text-[11px] font-bold uppercase text-[#FF9FCA]">
                  Team &amp; Payment Information
                </div>
                <div className="flex justify-between">
                  <span className="text-[#BCAEFF]">Team Leader</span>
                  <strong className="text-white">{team.leader_name}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#BCAEFF]">Leader Email</span>
                  <span className="text-white">{team.leader_email}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#BCAEFF]">Transaction ID</span>
                  <span className="font-mono text-white">{team.transaction_id}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#BCAEFF]">Calculated Fee</span>
                  <strong className="text-[#FF9FCA]">
                    ₹{team.expected_amount_inr} ({team.team_size} × ₹{team.expected_amount_inr / team.team_size})
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#BCAEFF]">Registration Status</span>
                  <StatusBadge status={team.registration_status} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#BCAEFF]">Payment Status</span>
                  <StatusBadge status={team.payment_status} />
                </div>
                {payment?.verified_at && (
                  <div className="flex justify-between text-[11px] text-emerald-300">
                    <span>Verified At</span>
                    <span>{new Date(payment.verified_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', timeZoneName: 'short' })}</span>
                  </div>
                )}

                {!freshSchema && <div className="pt-2">
                  {(() => {
                    const paymentDoc = findActiveDoc('payment_proof');
                    return paymentDoc ? (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewDoc({
                            id: paymentDoc.id,
                            title: `${team.registration_reference} — Payment Proof (TXN ${team.transaction_id})`,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#5B3DF5] px-3 py-1.5 font-semibold text-white hover:bg-[#8B75FF]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Inspect Payment Proof ({paymentDoc.storage_file_name})
                      </button>
                    ) : (
                      <span className="text-rose-300">No payment proof uploaded yet</span>
                    );
                  })()}
                </div>}
              </div>

              {/* Payment Confirmation & Review Decision */}
              <div className="rounded-xl border border-[#8B75FF]/20 bg-[#090814]/80 p-4 text-xs space-y-3">
                <div className="flex items-center gap-2 font-orbitron text-[11px] font-bold uppercase text-[#8B75FF]">
                  <ShieldCheck className="h-4 w-4 text-[#FF9FCA]" />
                  Finance Confirmation &amp; Credentials
                </div>
                {!freshSchema && <>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional finance / review verification notes..."
                  className="admin-input"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy || team.payment_status === 'approved' ||
                      !['submitted', 'payment_pending', 'payment_verified'].includes(String(team.upload_status))}
                    onClick={() => void handleConfirmPayment()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {team.payment_status === 'approved'
                      ? 'Payment Confirmed'
                      : 'Confirm Payment & Generate Credentials'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleReject()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject
                  </button>
                </div>

                </>}
                {emails.length > 0 && (
                  <div className="border-t border-[#8B75FF]/15 pt-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#BCAEFF]">
                      <Mail className="h-3.5 w-3.5 text-[#FF9FCA]" />
                      Leader Emails ({emails.length})
                    </div>
                    <div className="mt-1 space-y-1">
                      {emails.slice(0, 3).map((em) => (
                        <div key={em.id} className="flex items-center justify-between text-[11px]">
                          <span className="font-mono text-[#BCAEFF]">{em.email_type}</span>
                          <StatusBadge status={em.status} />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Team Members */}
            <div className="mt-5">
              <h4 className="mb-2.5 font-orbitron text-xs font-bold uppercase text-white">
                Team Members ({team.participants?.length ?? 0})
              </h4>
              <div className="overflow-x-auto rounded-xl border border-[#8B75FF]/20">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#8B75FF]/20 bg-[#090814]/80 text-[11px] uppercase text-[#BCAEFF]">
                      <th className="p-3">Participant</th>
                      <th className="p-3">CTF Username</th>
                      <th className="p-3">College</th>
                      <th className="p-3">Contact</th>
                      <th className="p-3">College ID Doc</th>
                      <th className="p-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#8B75FF]/15">
                    {(team.participants ?? []).map((p) => {
                      const idDoc = findActiveDoc('college_id', p.id);
                      return (
                        <tr key={p.id}>
                          <td className="p-3">
                            <div className="font-semibold text-white">
                              {p.full_name}
                              {p.is_leader && (
                                <span className="ml-2 rounded bg-[#5B3DF5]/30 px-1.5 py-0.5 font-mono text-[10px] text-[#FF9FCA]">
                                  Leader
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="p-3 font-mono text-[#FF9FCA]">@{p.ctf_username}</td>
                          <td className="p-3 text-[#BCAEFF]">{p.college_name}</td>
                          <td className="p-3">
                            <div>{p.email}</div>
                            <div className="font-mono text-[11px] text-[#BCAEFF]">
                              {p.phone_number}
                            </div>
                          </td>
                          <td className="p-3">
                            {freshSchema ? 'Team PDF' : idDoc ? (
                              <div className="flex items-center gap-2">
                                <StatusBadge status={idDoc.verification_status} />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewDoc({
                                      id: idDoc.id,
                                      title: `${p.full_name} — ${idDoc.storage_file_name}`,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded bg-[#5B3DF5]/30 px-2 py-1 text-[11px] text-[#FF9FCA] hover:bg-[#5B3DF5]/50"
                                >
                                  <Eye className="h-3 w-3" />
                                  View
                                </button>
                              </div>
                            ) : (
                              <span className="text-rose-300">Missing ID</span>
                            )}
                          </td>
                          <td className="p-3 text-right">
                            {!freshSchema && (<button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleRemoveParticipant(p.id, p.full_name)}
                              className="inline-flex items-center gap-1 rounded border border-rose-500/35 bg-rose-500/10 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                            >
                              <Trash2 className="h-3 w-3" />
                              Remove
                            </button>)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* History */}
            <div className="mt-5 rounded-xl border border-[#8B75FF]/20 bg-[#090814]/80 p-4">
              <div className="flex items-center gap-2 font-orbitron text-xs font-bold uppercase text-[#BCAEFF]">
                <History className="h-3.5 w-3.5 text-[#FF9FCA]" />
                Registration &amp; Payment Audit History
              </div>
              <div className="mt-3 space-y-2 text-xs">
                {history.map((h) => (
                  <div
                    key={h.id}
                    className="flex flex-wrap justify-between gap-2 border-b border-[#8B75FF]/10 pb-2"
                  >
                    <div>
                      <span className="font-mono font-semibold text-[#FF9FCA]">{h.action}</span>{' '}
                      <span className="text-[#BCAEFF]">({h.actor_email ?? 'system'})</span>
                      {h.notes && <div className="text-[#BCAEFF]/80">{h.notes}</div>}
                    </div>
                    <div className="font-mono text-[11px] text-[#BCAEFF]/70">
                      {new Date(h.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', timeZoneName: 'short' })}
                    </div>
                  </div>
                ))}
                {history.length === 0 && (
                  <div className="text-[#BCAEFF]/70">No audit entries yet.</div>
                )}
              </div>
            </div>
          </>
        )}

        <DocumentPreviewModal
          documentId={previewDoc?.id ?? null}
          title={previewDoc?.title}
          onClose={() => setPreviewDoc(null)}
        />
      </div>
    </div>
  );
}
