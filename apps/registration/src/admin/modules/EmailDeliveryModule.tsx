import { useCallback, useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  Mail,
  PauseCircle,
  Play,
  RotateCcw,
} from 'lucide-react';
import type { EmailAuditRecord, EmailQueueSummary } from '../../lib/types';
import { StatusBadge } from '../components/StatusBadge';
import {
  fetchEmailQueueAuditPaginated,
  fetchEmailQueueStats,
  toggleOutgoingEmailsEnabled,
  triggerProcessEmailQueue,
  triggerRequeueFailedEmails,
  inspectConfirmation,
} from '../services/adminService';

export function EmailDeliveryModule({
  canManage,
  refreshKey,
  onReload,
  onNotice,
}: {
  canManage: boolean;
  refreshKey: number;
  onReload: () => Promise<void>;
  onNotice: (type: 'ok' | 'err', text: string) => void;
}) {
  const [statusFilter, setStatusFilter] = useState<'all' | EmailAuditRecord['status']>('all');
  const [typeFilter, setTypeFilter] = useState<
    'all' | 'registration_acknowledgement' | 'ctf_credentials'
  >('all');
  const [page, setPage] = useState(1);
  const pageSize = 25;

  const [busy, setBusy] = useState<string | null>(null);
  const [queueStats, setQueueStats] = useState<EmailQueueSummary | null>(null);
  const [auditItems, setAuditItems] = useState<EmailAuditRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loadingAudit, setLoadingAudit] = useState(true);

  const loadData = useCallback(async () => {
    setLoadingAudit(true);
    try {
      const [stats, audit] = await Promise.all([
        fetchEmailQueueStats(),
        fetchEmailQueueAuditPaginated({
          page,
          pageSize,
          status: statusFilter,
          emailType: typeFilter,
        }),
      ]);
      setQueueStats(stats);
      setAuditItems(audit.items);
      setTotal(audit.total);
      setTotalPages(audit.totalPages);
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Unable to fetch email management data');
    } finally {
      setLoadingAudit(false);
    }
  }, [page, statusFilter, typeFilter, onNotice]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshKey]);

  const outgoingEnabled = Boolean(queueStats?.outgoing_emails_enabled);

  const handleToggleOutgoing = async () => {
    const next = !outgoingEnabled;
    if (
      next &&
      !window.confirm(
        'Enable LIVE outgoing emails for production?\n\nQueued confirmations will be sent to team leaders. Credentials will never be emailed.',
      )
    ) {
      return;
    }

    setBusy('toggle_outgoing');
    try {
      const res = await toggleOutgoingEmailsEnabled(next);
      setQueueStats((prev) =>
        prev ? { ...prev, outgoing_emails_enabled: res.outgoing_emails_enabled } : prev,
      );
      onNotice(
        'ok',
        res.outgoing_emails_enabled
          ? 'Outgoing emails are now ENABLED for production delivery.'
          : 'Outgoing emails are PAUSED (emails remain queued).',
      );
      await Promise.all([loadData(), onReload()]);
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Failed to toggle outgoing emails');
    } finally {
      setBusy(null);
    }
  };

  const handleProcessQueue = async () => {
    setBusy('queue_flush');
    try {
      const res = await triggerProcessEmailQueue();
      setQueueStats(res.summary);
      if ((res as { pausedByKillSwitch?: boolean }).pausedByKillSwitch) {
        onNotice('err', 'Outgoing emails are currently paused. Enable them above before flushing.');
      } else {
        onNotice(
          'ok',
          `Queue processed: ${res.sentCount} sent, ${res.requeuedCount} requeued, ${res.failedCount} failed, ${res.deferredCount} deferred, ${res.uncertainCount} uncertain.`,
        );
      }
      await Promise.all([loadData(), onReload()]);
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Failed to process email queue');
    } finally {
      setBusy(null);
    }
  };

  const handleRequeueFailed = async () => {
    setBusy('queue_requeue');
    try {
      const res = await triggerRequeueFailedEmails();
      onNotice(
        'ok',
        `Requeued ${res.requeuedCount} failed leader email(s) without regenerating credentials.`,
      );
      await loadData();
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Failed to requeue');
    } finally {
      setBusy(null);
    }
  };

  async function checkReceipt(id: string) {
    setBusy('receipt');
    try {
      const result = await inspectConfirmation(id);
      onNotice(
        result.confirmed ? 'ok' : 'err',
        result.confirmed ? 'Submission confirmed.' : 'No signed receipt yet. Do not resend.',
      );
      await loadData();
    } catch {
      onNotice('err', 'Receipt check unavailable. No email was sent by this check.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Outgoing Email Production Kill-Switch */}
      <div className="admin-panel rounded-2xl border border-[#8B75FF]/35 p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 font-orbitron text-sm font-bold text-white">
              {outgoingEnabled ? (
                <Mail className="h-4 w-4 text-emerald-400" />
              ) : (
                <PauseCircle className="h-4 w-4 text-amber-300" />
              )}
              Outgoing Email Control (Team Leaders Only)
            </div>
            <p className="mt-1 text-xs text-[#BCAEFF]">
              {outgoingEnabled
                ? 'Only the team leader receives a confirmation. Credentials are never emailed.'
                : 'Delivery is paused. Confirmation messages remain queued.'}
            </p>
          </div>

          <button
            type="button"
            disabled={
              !canManage || !!busy || (!outgoingEnabled && queueStats?.relay_health !== 'healthy')
            }
            onClick={() => void handleToggleOutgoing()}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 font-orbitron text-xs font-bold uppercase text-white transition disabled:opacity-50 ${
              outgoingEnabled ? 'bg-amber-600 hover:bg-amber-700' : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {outgoingEnabled ? 'Pause Outgoing Emails' : 'Enable Outgoing Emails (Production)'}
          </button>
        </div>
      </div>

      {/* Queue Controls & Daily Stats */}
      <div className="admin-panel rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 font-orbitron text-sm font-bold text-white">
              <Clock className="h-4 w-4 text-[#FF9FCA]" />
              Team-Leader Email Queue ({queueStats?.daily_limit ?? 95} / rolling 24 hours)
            </div>
            <p className="mt-1 text-xs text-[#BCAEFF]">
              One confirmation per completed team. Sent means accepted by the relay.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={
                !canManage || !outgoingEnabled || queueStats?.relay_health !== 'healthy' || busy !== null
              }
              onClick={() => void handleProcessQueue()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#5B3DF5] px-3.5 py-2 font-orbitron text-[11px] font-bold uppercase text-white hover:bg-[#8B75FF] disabled:opacity-50"
            >
              {busy === 'queue_flush' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              Process next confirmation
            </button>
            <button
              type="button"
              disabled={!canManage || !queueStats?.failed || busy !== null}
              onClick={() => void handleRequeueFailed()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#8B75FF]/35 px-3.5 py-2 text-xs font-semibold text-[#BCAEFF] hover:border-[#FF9FCA] hover:text-[#FF9FCA] disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Requeue All Failed
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            {
              label: 'Sent in 24h',
              value: queueStats ? `${queueStats.sent_today} / ${queueStats.daily_limit}` : '—',
            },
            { label: 'Remaining quota', value: queueStats?.remaining_today ?? 'Unknown' },
            { label: 'Relay', value: queueStats?.relay_health ?? 'Unknown' },
            { label: 'Deferred', value: queueStats?.deferred ?? '—' },
            { label: 'Uncertain', value: queueStats?.uncertain ?? '—' },
            { label: 'Processing', value: queueStats?.processing ?? '—' },
            { label: 'Pending', value: queueStats ? queueStats.queued : '—' },
            { label: 'Failed', value: queueStats ? queueStats.failed : '—' },
            { label: 'Total Sent', value: queueStats ? queueStats.total_sent : '—' },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-[#8B75FF]/20 bg-[#090814]/70 px-3.5 py-2.5"
            >
              <div className="text-[11px] uppercase tracking-wider text-[#BCAEFF]">{stat.label}</div>
              <div className="mt-1 font-orbitron text-lg font-bold text-white">{stat.value}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Email Delivery Audit History Table */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-orbitron text-base font-bold text-white">
            Email Delivery Audit History ({total})
          </h3>
          <p className="text-xs text-[#BCAEFF]">
            Paginated team-leader delivery logs, error tracking, and retry controls.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as typeof typeFilter);
              setPage(1);
            }}
            className="rounded-xl border border-[#8B75FF]/30 bg-[#090814] px-3 py-2 text-xs text-white"
          >
            <option value="all">All email types</option>
            <option value="registration_acknowledgement">Registration confirmation</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as typeof statusFilter);
              setPage(1);
            }}
            className="rounded-xl border border-[#8B75FF]/30 bg-[#090814] px-3 py-2 text-xs text-white"
          >
            <option value="all">All Queue States</option>
            <option value="queued">Pending</option>
            <option value="processing">Processing</option>
            <option value="deferred">Deferred</option>
            <option value="uncertain">Uncertain</option>
            <option value="sent">Sent</option>
            <option value="failed">Failed</option>
          </select>
        </div>
      </div>

      <div className="admin-panel overflow-x-auto rounded-2xl">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#8B75FF]/20 text-[11px] uppercase tracking-wider text-[#BCAEFF]">
              <th className="p-3.5">Team / Ref</th>
              <th className="p-3.5">Stage</th>
              <th className="p-3.5">Leader Recipient</th>
              <th className="p-3.5">Status</th>
              <th className="p-3.5">Attempts</th>
              <th className="p-3.5">Sent Timestamp</th>
              <th className="p-3.5">Last Error</th>
              <th className="p-3.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#8B75FF]/15">
            {loadingAudit ? (
              <tr>
                <td colSpan={8} className="p-8 text-center text-[#BCAEFF]">
                  <Loader2 className="mr-2 inline h-4 w-4 animate-spin text-[#FF9FCA]" />
                  Loading email delivery audit...
                </td>
              </tr>
            ) : (
              auditItems.map((item) => (
                <tr key={item.id}>
                  <td className="p-3.5">
                    <div className="font-semibold text-white">{item.teams?.team_name ?? '—'}</div>
                    <div className="font-mono text-[11px] text-[#FF9FCA]">
                      {item.teams?.registration_reference ?? item.team_id ?? '—'}
                    </div>
                  </td>
                  <td className="p-3.5 font-mono text-[11px]">
                    {item.email_type === 'registration_acknowledgement' ? 'Confirmation' : 'Historical'}
                  </td>
                  <td className="p-3.5 text-[#BCAEFF]">{item.recipient_email}</td>
                  <td className="p-3.5">
                    <StatusBadge status={item.status} />
                  </td>
                  <td className="p-3.5 font-mono">{item.attempts}</td>
                  <td className="p-3.5 font-mono text-[#BCAEFF]">
                    {item.sent_at
                      ? new Date(item.sent_at).toLocaleString('en-IN', {
                          timeZone: 'Asia/Kolkata',
                          timeZoneName: 'short',
                        })
                      : '—'}
                  </td>
                  <td className="max-w-xs truncate p-3.5 text-rose-300">{item.last_error || '—'}</td>
                  <td className="p-3.5 text-right">
                    {item.status === 'uncertain' && canManage ? (
                      <button
                        type="button"
                        disabled={!!busy}
                        className="text-amber-300 underline"
                        onClick={() => void checkReceipt(item.id)}
                      >
                        Check receipt
                      </button>
                    ) : (
                      <span className="text-[11px] text-[#BCAEFF]/50">—</span>
                    )}
                  </td>
                </tr>
              ))
            )}
            {!loadingAudit && auditItems.length === 0 && (
              <tr>
                <td colSpan={8} className="p-8 text-center text-[#BCAEFF]">
                  No email queue entries matching the current filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-xs text-[#BCAEFF]">
        <div>
          Page <strong className="text-white">{page}</strong> of{' '}
          <strong className="text-white">{totalPages}</strong> ({total} entry/entries)
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1 || loadingAudit}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 rounded-lg border border-[#8B75FF]/30 px-3 py-1.5 hover:border-[#FF9FCA] disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Previous
          </button>
          <button
            type="button"
            disabled={page >= totalPages || loadingAudit}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex items-center gap-1 rounded-lg border border-[#8B75FF]/30 px-3 py-1.5 hover:border-[#FF9FCA] disabled:opacity-40"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
