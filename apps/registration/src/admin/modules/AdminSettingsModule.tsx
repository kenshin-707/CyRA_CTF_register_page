import { useEffect, useState } from 'react';
import { Activity, FileClock, Shield, Users } from 'lucide-react';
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
  const [serviceHealth, setServiceHealth] = useState<string>('Checking...');

  const loadSettings = async () => {
    try {
      const [list, logs] = await Promise.all([fetchAdminUsers(), fetchAdminAuditLogs()]);
      setAdmins(list);
      setAuditLogs(logs);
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
  };

  useEffect(() => {
    void loadSettings();
  }, []);

  const handleToggleAdmin = async (target: AdminUserRecord) => {
    if (target.id === currentAdmin.id) {
      onNotice('err', 'You cannot deactivate your own active administrator session.');
      return;
    }
    try {
      await setAdminUserActive(target.id, !target.is_active);
      onNotice('ok', `Updated ${target.email} active=${!target.is_active}.`);
      await loadSettings();
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Role update requires super_admin privileges');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-orbitron text-xl font-bold text-white">Admin Settings &amp; Audit Trail</h2>
        <p className="text-xs text-[#BCAEFF]">
          Session diagnostics, role-based access control directory, Google Drive vault health, and audit logs.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="admin-panel rounded-2xl p-5 text-xs space-y-2.5">
          <div className="flex items-center gap-2 font-orbitron text-sm font-bold text-white">
            <Shield className="h-4 w-4 text-[#FF9FCA]" />
            Active Session
          </div>
          <div>Name: <strong className="text-white">{currentAdmin.full_name}</strong></div>
          <div>Email: <strong className="text-white">{currentAdmin.email}</strong></div>
          <div>Role: <span className="font-mono text-[#FF9FCA]">{currentAdmin.role}</span></div>
        </div>

        <div className="admin-panel rounded-2xl p-5 text-xs space-y-2.5">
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
        <div className="flex items-center gap-2 font-orbitron text-sm font-bold text-white">
          <FileClock className="h-4 w-4 text-[#8B75FF]" />
          Recent Administrative Audit Trail (<code>public.admin_audit_logs</code>)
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
              {auditLogs.slice(0, 25).map((log) => (
                <tr key={log.id}>
                  <td className="py-2 pr-3 font-mono text-[#BCAEFF]">
                    {new Date(log.created_at).toLocaleString()}
                  </td>
                  <td className="py-2 pr-3 text-white">{log.actor_email}</td>
                  <td className="py-2 pr-3 font-mono text-[#FF9FCA]">{log.action}</td>
                  <td className="py-2 pr-3 font-mono text-[#BCAEFF]">{log.target_type}</td>
                  <td className="py-2 max-w-xs truncate font-mono text-[11px] text-[#BCAEFF]/80">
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
