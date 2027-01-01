import { freshSchema } from '../../registration/pdfMode';
import {PdfOrders} from './PdfOrders';
import {pdfMode} from '../../registration/pdfMode';
import { ReservationMonitor } from './ReservationMonitor';
import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  FileClock,
  Shield,
  Users,
} from 'lucide-react';
import type { AdminAuditLogRecord, AdminUserRecord } from '../../lib/types';
import {
  checkBackendHealth,
  fetchAdminAuditLogs,
  fetchAdminUsers,
  setAdminUserActive,
} from '../services/adminService';

export function AdminSettingsModule({
  currentAdmin,
  onNotice,
}: {
  currentAdmin: AdminUserRecord;
  onNotice: (type: 'ok' | 'err', text: string) => void;
}) {
  const [admins, setAdmins] = useState<AdminUserRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogRecord[]>([]);
  const [logPage, setLogPage] = useState(1);
  const [logTotal, setLogTotal] = useState(0);
  const [logTotalPages, setLogTotalPages] = useState(1);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [serviceHealth, setServiceHealth] = useState<string>('Checking...');

  const loadAdminsAndHealth = useCallback(async () => {
    try {
      const list = currentAdmin.role==='super_admin'?await fetchAdminUsers():[currentAdmin];
      setAdmins(list);
    } catch {
      // Ignore partial permission error
    }
    try {
      const health = await checkBackendHealth();
      setServiceHealth(
        `Online (DB: ${health.database ?? 'supabase'}, Storage: ${health.storage ?? 'unknown'}, keyVersion: ${health.keyVersion ?? 'n/a'})`
      );
    } catch (err) {
      setServiceHealth(`Offline (${err instanceof Error ? err.message : 'Unreachable'})`);
    }
  }, [currentAdmin]);

  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const res = await fetchAdminAuditLogs(logPage, 25);
      setAuditLogs(res.logs);
      setLogTotal(res.total);
      setLogTotalPages(res.totalPages);
    } catch {
      // Ignore partial permission error
    } finally {
      setLoadingLogs(false);
    }
  }, [logPage]);

  useEffect(() => {
    void loadAdminsAndHealth();
  }, [loadAdminsAndHealth]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const handleToggleAdmin = async (target: AdminUserRecord) => {
    if (target.id === currentAdmin.id) {
      onNotice('err', 'You cannot deactivate your own active administrator session.');
      return;
    }
    try {
      await setAdminUserActive(target.id, !target.is_active);
      onNotice('ok', `Updated ${target.email} active=${!target.is_active}.`);
      await Promise.all([loadAdminsAndHealth(), loadLogs()]);
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Role update requires super_admin privileges');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-orbitron text-xl font-bold text-white">Admin Settings &amp; Audit Trail</h2>
        <p className="text-xs text-[#BCAEFF]">
          Session diagnostics, role-based access control directory, Google Drive vault health, and paginated audit logs.
        </p>
      </div>

      {pdfMode && (currentAdmin.role==="admin" || currentAdmin.role==="super_admin") && <PdfOrders/>}
      {!freshSchema && currentAdmin.role === "super_admin" && <ReservationMonitor onChange={loadLogs} />}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="admin-panel space-y-2.5 rounded-2xl p-5 text-xs">
          <div className="flex items-center gap-2 font-orbitron text-sm font-bold text-white">
            <Shield className="h-4 w-4 text-[#FF9FCA]" />
            Active Session
          </div>
          <div>Name: <strong className="text-white">{currentAdmin.full_name}</strong></div>
          <div>Email: <strong className="text-white">{currentAdmin.email}</strong></div>
          <div>Role: <span className="font-mono text-[#FF9FCA]">{currentAdmin.role}</span></div>
        </div>

        <div className="admin-panel space-y-2.5 rounded-2xl p-5 text-xs">
          <div className="flex items-center gap-2 font-orbitron text-sm font-bold text-white">
            <Activity className="h-4 w-4 text-[#8B75FF]" />
            Unified Vercel Deployment Diagnostics
          </div>
          <div>Public Route: <code className="text-[#FF9FCA]">/</code> &amp; <code className="text-[#FF9FCA]">/register</code></div>
          <div>Admin Route: <code className="text-[#FF9FCA]">/k3nsh1n</code></div>
          <div>Backend Health: <strong className="text-white">{serviceHealth}</strong></div>
        </div>
      </div>

      <div className="admin-panel rounded-2xl p-5">
        <div className="flex items-center gap-2 font-orbitron text-sm font-bold text-white">
          <Users className="h-4 w-4 text-[#FF9FCA]" />
          Authorized Administrators (<code>public.admin_users</code>)
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#8B75FF]/20 text-[11px] uppercase tracking-wider text-[#BCAEFF]">
                <th className="py-2.5 pr-3">Name</th>
                <th className="py-2.5 pr-3">Email</th>
                <th className="py-2.5 pr-3">Role</th>
                <th className="py-2.5 pr-3">State</th>
                <th className="py-2.5 text-right">Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#8B75FF]/15">
              {admins.map((a) => (
                <tr key={a.id}>
                  <td className="py-2.5 pr-3 font-semibold text-white">{a.full_name}</td>
                  <td className="py-2.5 pr-3 text-[#BCAEFF]">{a.email}</td>
                  <td className="py-2.5 pr-3 font-mono text-[#FF9FCA]">{a.role}</td>
                  <td className="py-2.5 pr-3">{a.is_active ? 'Active' : 'Disabled'}</td>
                  <td className="py-2.5 text-right">
                    {currentAdmin.role === 'super_admin' && a.id !== currentAdmin.id ? (
                      <button
                        type="button"
                        onClick={() => void handleToggleAdmin(a)}
                        className="rounded-lg border border-[#8B75FF]/35 px-2.5 py-1 text-[11px] font-semibold hover:border-[#FF9FCA]"
                      >
                        {a.is_active ? 'Disable' : 'Enable'}
                      </button>
                    ) : (
                      <span className="text-[#BCAEFF]/50">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="admin-panel rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-orbitron text-sm font-bold text-white">
            <FileClock className="h-4 w-4 text-[#8B75FF]" />
            Administrative Audit Trail ({logTotal} record(s))
          </div>
          <div className="flex items-center gap-2 text-xs text-[#BCAEFF]">
            <span>
              Page <strong className="text-white">{logPage}</strong> / {logTotalPages}
            </span>
            <button
              type="button"
              disabled={logPage <= 1 || loadingLogs}
              onClick={() => setLogPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-[#8B75FF]/30 p-1.5 hover:border-[#FF9FCA] disabled:opacity-40"
              aria-label="Previous audit log page"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={logPage >= logTotalPages || loadingLogs}
              onClick={() => setLogPage((p) => Math.min(logTotalPages, p + 1))}
              className="rounded-lg border border-[#8B75FF]/30 p-1.5 hover:border-[#FF9FCA] disabled:opacity-40"
              aria-label="Next audit log page"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#8B75FF]/20 text-[11px] uppercase tracking-wider text-[#BCAEFF]">
                <th className="py-2.5 pr-3">Timestamp</th>
                <th className="py-2.5 pr-3">Actor</th>
                <th className="py-2.5 pr-3">Action</th>
                <th className="py-2.5 pr-3">Target</th>
                <th className="py-2.5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#8B75FF]/15">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-2 pr-3 font-mono text-[#BCAEFF]">
                    {new Date(log.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', timeZoneName: 'short' })}
                  </td>
                  <td className="py-2 pr-3 text-white">{log.actor_email}</td>
                  <td className="py-2 pr-3 font-mono text-[#FF9FCA]">{log.action}</td>
                  <td className="py-2 pr-3 font-mono text-[#BCAEFF]">{log.target_type}</td>
                  <td className="max-w-xs truncate py-2 font-mono text-[11px] text-[#BCAEFF]/80">
                    {JSON.stringify(log.details)}
                  </td>
                </tr>
              ))}
              {auditLogs.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-[#BCAEFF]/70">
                    No administrative actions recorded yet.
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
