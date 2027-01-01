import { useEffect, useState } from 'react';
import { AlertTriangle, Download, Loader2, ShieldAlert } from 'lucide-react';
import type { CredentialExportAuditLog, TeamCategory } from '../../lib/types';
import { downloadAuthorizedCredentialsCsv, fetchExportAuditLogs } from '../services/adminService';

export function CredentialExportModule({
  onNotice,
}: {
  onNotice: (type: 'ok' | 'err', text: string) => void;
}) {
  const [category, setCategory] = useState<'all' | TeamCategory>('all');
  const [reason, setReason] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [auditLogs, setAuditLogs] = useState<CredentialExportAuditLog[]>([]);

  const loadLogs = async () => {
    try {
      const logs = await fetchExportAuditLogs();
      setAuditLogs(logs);
    } catch {
      // Ignore if reviewer role lacks export log permission
    }
  };

  useEffect(() => {
    void loadLogs();
  }, []);

  const handleExport = async () => {
    if (!acknowledged) {
      onNotice('err', 'Acknowledge the sensitive credential handling policy before exporting.');
      return;
    }
    setBusy(true);
    try {
      await downloadAuthorizedCredentialsCsv({
        reason: reason.trim(),
        adminPassword,
        category: category === 'all' ? undefined : category,
      });
      setAdminPassword('');
      setReason('');
      setAcknowledged(false);
      onNotice('ok', 'Authorized CSV exported and permanently audit logged.');
      await loadLogs();
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Credential export failed');
    } finally {
      setAdminPassword('');
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-orbitron text-xl font-bold text-white">Credential CSV Export</h2>
        <p className="text-xs text-[#BCAEFF]">
          Step-up authenticated CSV export for provisioning participant accounts onto the CTF platform.
        </p>
      </div>

      <div className="admin-panel rounded-2xl border-rose-500/35 p-6">
        <div className="flex items-start gap-3 text-rose-300">
          <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0" />
          <div>
            <h3 className="font-orbitron text-base font-bold">Sensitive Plaintext Decryption Warning</h3>
            <p className="mt-1 text-xs leading-relaxed text-[#BCAEFF]">
              Exporting decrypts AES-256-GCM credentials in memory on the backend service and streams a CSV containing plaintext passwords. Every export requires step-up password verification against Supabase Auth and writes an immutable entry to <code>credential_export_audit_logs</code> and <code>admin_audit_logs</code>.
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold uppercase text-[#BCAEFF]">Scope</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as 'all' | TeamCategory)}
              className="mt-1.5 w-full rounded-xl border border-[#8B75FF]/30 bg-[#090814] px-3 py-2 text-sm text-white"
            >
              <option value="all">All Approved Participants</option>
              <option value="internal">Internal Only</option>
              <option value="external">External Only</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#BCAEFF]">
              Audit Justification *
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. CTFd platform initial user import"
              className="admin-input mt-1.5"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#BCAEFF]">
              Re-enter Admin Password *
            </label>
            <input
              type="password"
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              placeholder="Verify Supabase Auth password"
              className="admin-input mt-1.5"
            />
          </div>
        </div>

        <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-xs text-[#BCAEFF]">
          <input
            type="checkbox"
            checked={acknowledged}
            onChange={(e) => setAcknowledged(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-rose-500"
          />
          <span>
            I confirm this export is strictly for CTF platform provisioning, will be deleted immediately after import, and will be attributed to my administrator account.
          </span>
        </label>

        <div className="mt-5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleExport()}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 font-orbitron text-xs font-bold uppercase text-white hover:bg-rose-700 disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Authorize &amp; Export Credentials CSV
          </button>
        </div>
      </div>

      <div className="admin-panel rounded-2xl p-5">
        <div className="flex items-center gap-2 font-orbitron text-sm font-bold text-white">
          <ShieldAlert className="h-4 w-4 text-[#FF9FCA]" />
          Credential Export Audit Trail
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#8B75FF]/20 text-[11px] uppercase tracking-wider text-[#BCAEFF]">
                <th className="py-2.5 pr-3">Timestamp</th>
                <th className="py-2.5 pr-3">Administrator</th>
                <th className="py-2.5 pr-3">Records</th>
                <th className="py-2.5 pr-3">Reason</th>
                <th className="py-2.5">Scope</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#8B75FF]/15">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-2.5 pr-3 font-mono text-[#BCAEFF]">
                    {new Date(log.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', timeZoneName: 'short' })}
                  </td>
                  <td className="py-2.5 pr-3 text-white">{log.exporter_email}</td>
                  <td className="py-2.5 pr-3 font-mono font-bold text-[#FF9FCA]">{log.record_count}</td>
                  <td className="py-2.5 pr-3">{log.export_reason}</td>
                  <td className="py-2.5 font-mono text-[#BCAEFF]">
                    {String(log.filter_summary?.category ?? 'all')}
                  </td>
                </tr>
              ))}
              {auditLogs.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-[#BCAEFF]/70">
                    No credential exports logged yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
