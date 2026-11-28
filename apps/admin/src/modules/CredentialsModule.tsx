import { useState } from 'react';
import { CheckSquare, KeyRound, Loader2 } from 'lucide-react';
import type { CredentialStatusRecord, TeamCategory } from '../../../../shared/types';
import { StatusBadge } from '../components/StatusBadge';
import { toggleCredentialProvisioning, triggerGenerateCredentials } from '../services/adminService';

export function CredentialsModule({
  credentials,
  onReload,
  onNotice,
}: {
  credentials: CredentialStatusRecord[];
  onReload: () => Promise<void>;
  onNotice: (type: 'ok' | 'err', text: string) => void;
}) {
  const [categoryFilter, setCategoryFilter] = useState<'all' | TeamCategory>('all');
  const [busy, setBusy] = useState<string | null>(null);

  const visible = credentials.filter((c) =>
    categoryFilter === 'all' ? true : c.teams?.team_category === categoryFilter
  );

  const handleGenerate = async () => {
    setBusy('generate');
    try {
      const res = await triggerGenerateCredentials();
      onNotice(
        'ok',
        `Generated ${res.generatedCount} unique encrypted password(s), skipped ${res.skippedCount} existing.`
      );
      await onReload();
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Credential generation failed');
    } finally {
      setBusy(null);
    }
  };

  const handleToggleProvision = async (cred: CredentialStatusRecord) => {
    const next =
      cred.platform_provisioning_status === 'platform_account_provisioned'
        ? 'platform_account_pending'
        : 'platform_account_provisioned';
    setBusy(cred.id);
    try {
      await toggleCredentialProvisioning([cred.id], next);
      await onReload();
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Provisioning update failed');
    } finally {
      setBusy(null);
    }
  };

  const handleMarkAllVisibleProvisioned = async () => {
    const pendingIds = visible
      .filter((c) => c.platform_provisioning_status === 'platform_account_pending')
      .map((c) => c.id);
    if (pendingIds.length === 0) return;
    setBusy('bulk_provision');
    try {
      const res = await toggleCredentialProvisioning(pendingIds, 'platform_account_provisioned');
      onNotice('ok', `Marked ${res.updatedCount} account(s) as platform_account_provisioned.`);
      await onReload();
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Bulk provisioning failed');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-orbitron text-xl font-bold text-white">Credential Management</h2>
          <p className="text-xs text-[#BCAEFF]">
            Generate unique CSPRNG passwords (AES-256-GCM encrypted) for approved participants and track CTF platform provisioning.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleGenerate()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#5B3DF5] px-4 py-2 font-orbitron text-xs font-bold uppercase text-white hover:bg-[#8B75FF] disabled:opacity-50"
          >
            {busy === 'generate' ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
            Generate Passwords (Approved)
          </button>

          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleMarkAllVisibleProvisioned()}
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 font-orbitron text-xs font-bold uppercase text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
          >
            <CheckSquare className="h-4 w-4" />
            Mark Pending Provisioned
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 rounded-xl border border-[#8B75FF]/25 bg-[#151126]/80 px-4 py-3 text-xs text-[#BCAEFF]">
        <span>
          <strong>Zero Plaintext Policy:</strong> Passwords are never returned by ordinary queries or rendered in tables.
        </span>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'all' | TeamCategory)}
          className="rounded-lg border border-[#8B75FF]/30 bg-[#090814] px-2.5 py-1 text-xs text-white"
        >
          <option value="all">All Tracks</option>
          <option value="internal">Internal</option>
          <option value="external">External</option>
        </select>
      </div>

      <div className="admin-panel overflow-x-auto rounded-2xl">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#8B75FF]/20 text-[11px] uppercase tracking-wider text-[#BCAEFF]">
              <th className="p-3.5">CTF Username</th>
              <th className="p-3.5">Participant / Team</th>
              <th className="p-3.5">Credential Status</th>
              <th className="p-3.5">Key Version</th>
              <th className="p-3.5">Platform Provisioning</th>
              <th className="p-3.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#8B75FF]/15">
            {visible.map((cred) => (
              <tr key={cred.id}>
                <td className="p-3.5 font-mono font-semibold text-[#FF9FCA]">{cred.platform_username}</td>
                <td className="p-3.5">
                  <div className="font-semibold text-white">{cred.participants?.full_name}</div>
                  <div className="text-[11px] text-[#BCAEFF]">
                    {cred.teams?.team_name} · {cred.teams?.registration_reference} ({cred.teams?.team_category})
                  </div>
                </td>
                <td className="p-3.5"><StatusBadge status={cred.credential_status} /></td>
                <td className="p-3.5 font-mono text-[#BCAEFF]">{cred.encryption_key_version}</td>
                <td className="p-3.5"><StatusBadge status={cred.platform_provisioning_status} /></td>
                <td className="p-3.5 text-right">
                  <button
                    type="button"
                    disabled={busy === cred.id}
                    onClick={() => void handleToggleProvision(cred)}
                    className="rounded-lg border border-[#8B75FF]/35 px-3 py-1.5 font-semibold text-[#BCAEFF] hover:border-[#FF9FCA] hover:text-[#FF9FCA]"
                  >
                    {cred.platform_provisioning_status === 'platform_account_provisioned'
                      ? 'Set Pending'
                      : 'Mark Provisioned'}
                  </button>
                </td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={6} className="p-8 text-center text-[#BCAEFF]">
                  No credentials generated yet. Approve registrations first, then click Generate Passwords.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
