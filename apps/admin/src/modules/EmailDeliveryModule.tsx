import { useState } from 'react';
import { Loader2, Mail, RotateCcw } from 'lucide-react';
import type { CredentialStatusRecord, EmailDeliveryStatus } from '../../../../shared/types';
import { StatusBadge } from '../components/StatusBadge';
import { triggerSendCredentialEmails } from '../services/adminService';

export function EmailDeliveryModule({
  credentials,
  onReload,
  onNotice,
}: {
  credentials: CredentialStatusRecord[];
  onReload: () => Promise<void>;
  onNotice: (type: 'ok' | 'err', text: string) => void;
}) {
  const [filter, setFilter] = useState<'all' | EmailDeliveryStatus>('all');
  const [busy, setBusy] = useState<string | null>(null);

  const visible = credentials.filter((c) =>
    filter === 'all' ? true : c.email_delivery_status === filter
  );

  const handleDispatch = async (mode: 'all_unsent' | 'retry_failed') => {
    setBusy(mode);
    try {
      const res = await triggerSendCredentialEmails(mode);
      onNotice(
        'ok',
        `Resend dispatch complete — sent: ${res.sentCount}, failed: ${res.failedCount}, skipped already sent: ${res.skippedAlreadySentCount}.`
      );
      await onReload();
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Email dispatch failed');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-orbitron text-xl font-bold text-white">Email Delivery Status</h2>
          <p className="text-xs text-[#BCAEFF]">
            Idempotent Resend credential email delivery tracker and failed-delivery retry controls.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleDispatch('all_unsent')}
            className="inline-flex items-center gap-2 rounded-xl bg-[#5B3DF5] px-4 py-2 font-orbitron text-xs font-bold uppercase text-white hover:bg-[#8B75FF] disabled:opacity-50"
          >
            {busy === 'all_unsent' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
            Send Pending Credentials
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleDispatch('retry_failed')}
            className="inline-flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2 font-orbitron text-xs font-bold uppercase text-amber-300 hover:bg-amber-500/20 disabled:opacity-50"
          >
            {busy === 'retry_failed' ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
            Retry Failed Emails
          </button>
        </div>
      </div>

      <div className="flex justify-end">
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as 'all' | EmailDeliveryStatus)}
          className="rounded-xl border border-[#8B75FF]/30 bg-[#090814] px-3 py-2 text-xs text-white"
        >
          <option value="all">All Delivery States</option>
          <option value="pending">Pending</option>
          <option value="email_sent">Sent</option>
          <option value="email_failed">Failed</option>
        </select>
      </div>

      <div className="admin-panel overflow-x-auto rounded-2xl">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#8B75FF]/20 text-[11px] uppercase tracking-wider text-[#BCAEFF]">
              <th className="p-3.5">Recipient</th>
              <th className="p-3.5">Username / Team</th>
              <th className="p-3.5">Delivery Status</th>
              <th className="p-3.5">Attempts</th>
              <th className="p-3.5">Sent Timestamp</th>
              <th className="p-3.5">Last Error</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#8B75FF]/15">
            {visible.map((cred) => (
              <tr key={cred.id}>
                <td className="p-3.5">
                  <div className="font-semibold text-white">{cred.participants?.full_name}</div>
                  <div className="text-[#BCAEFF]">{cred.participants?.email}</div>
                </td>
                <td className="p-3.5">
                  <div className="font-mono text-[#FF9FCA]">@{cred.platform_username}</div>
                  <div className="text-[11px] text-[#BCAEFF]">{cred.teams?.team_name}</div>
                </td>
                <td className="p-3.5"><StatusBadge status={cred.email_delivery_status} /></td>
                <td className="p-3.5 font-mono">{cred.email_attempts}</td>
                <td className="p-3.5 font-mono text-[#BCAEFF]">
                  {cred.email_sent_at ? new Date(cred.email_sent_at).toLocaleString() : '—'}
                </td>
                <td className="p-3.5 max-w-xs truncate text-rose-300">
                  {cred.last_email_error || '—'}
                </td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={6} className="p-8 text-center text-[#BCAEFF]">
                  No credential email records matching this filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
