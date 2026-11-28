import { useEffect, useState } from 'react';
import { Activity, Shield, Users } from 'lucide-react';
import type { AdminUserRecord } from '../../../../shared/types';
import { CREDENTIAL_SERVICE_URL, PUBLIC_SITE_URL } from '../lib/supabase';
import {
  checkCredentialServiceHealth,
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
  const [serviceHealth, setServiceHealth] = useState<string>('Checking...');

  const loadSettings = async () => {
    try {
      const list = await fetchAdminUsers();
      setAdmins(list);
    } catch {
      // Ignore
    }
    try {
      const health = await checkCredentialServiceHealth();
      setServiceHealth(`Online (keyVersion: ${health.keyVersion ?? 'n/a'})`);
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
        <h2 className="font-orbitron text-xl font-bold text-white">Admin Settings</h2>
        <p className="text-xs text-[#BCAEFF]">
          Session diagnostics, role-based access control directory, and decoupled service endpoints.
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
            Deployment Endpoints
          </div>
          <div>Public Registration URL: <code className="text-[#FF9FCA]">{PUBLIC_SITE_URL}</code></div>
          <div>Credential Service URL: <code className="text-[#FF9FCA]">{CREDENTIAL_SERVICE_URL}</code></div>
          <div>Credential Service Health: <strong className="text-white">{serviceHealth}</strong></div>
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
    </div>
  );
}
