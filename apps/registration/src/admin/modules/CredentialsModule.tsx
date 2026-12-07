import { useMemo, useState } from 'react';
import {
  Check,
  CheckSquare,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Search,
  Unlock,
} from 'lucide-react';
import type { CredentialStatusRecord, TeamCategory } from '../../lib/types';
import { StatusBadge } from '../components/StatusBadge';
import {
  revealAdminCredentials,
  toggleCredentialProvisioning,
  triggerGenerateCredentials,
} from '../services/adminService';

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
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [adminPassword, setAdminPassword] = useState('');
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, string>>({});
  const [visibleRows, setVisibleRows] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return credentials.filter((c) => {
      if (categoryFilter !== 'all' && c.teams?.team_category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        c.platform_username.toLowerCase().includes(q) ||
        (c.participants?.full_name ?? '').toLowerCase().includes(q) ||
        (c.participants?.email ?? '').toLowerCase().includes(q) ||
        (c.teams?.team_name ?? '').toLowerCase().includes(q) ||
        (c.teams?.registration_reference ?? '').toLowerCase().includes(q)
      );
    });
  }, [credentials, categoryFilter, query]);

  const unlockedCount = Object.keys(revealedPasswords).length;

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

  const handleUnlockPasswords = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminPassword || adminPassword.length < 6) {
      onNotice('err', 'Enter your administrator password to unlock participant passwords.');
      return;
    }

    setBusy('unlock');
    try {
      const items = await revealAdminCredentials({
        adminPassword,
        category: categoryFilter === 'all' ? undefined : categoryFilter,
      });
      const map: Record<string, string> = {};
      for (const item of items) {
        map[item.id] = item.password;
      }
      setRevealedPasswords((prev) => ({ ...prev, ...map }));
      setAdminPassword('');
      onNotice('ok', `Unlocked ${items.length} credential password(s) in memory (audit logged).`);
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Failed to unlock credentials');
    } finally {
      setBusy(null);
    }
  };

  const handleLockPasswords = () => {
    setRevealedPasswords({});
    setVisibleRows({});
    setAdminPassword('');
    onNotice('ok', 'Cleared unlocked passwords from view.');
  };

  const toggleRowVisibility = (id: string) => {
    setVisibleRows((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopy = async (id: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      onNotice('ok', `Copied ${label} to clipboard.`);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === id ? null : cur));
      }, 1500);
    } catch {
      onNotice('err', 'Clipboard access was blocked by the browser.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-orbitron text-xl font-bold text-white">Credentials &amp; Passwords</h2>
          <p className="text-xs text-[#BCAEFF]">
            View CTF usernames and unlock step-up decrypted passwords, generate missing credentials, and track platform provisioning.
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

      {/* Step-up Authentication Panel for Viewing Plaintext Passwords */}
      <div className="admin-panel rounded-2xl border border-[#8B75FF]/30 p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-2.5 text-xs text-[#BCAEFF]">
            {unlockedCount > 0 ? (
              <Unlock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#FF9FCA]" />
            )}
            <div>
              <span className="font-semibold text-white">
                {unlockedCount > 0
                  ? `Passwords unlocked in memory (${unlockedCount} credential${unlockedCount === 1 ? '' : 's'})`
                  : 'Passwords are encrypted at rest (AES-256-GCM)'}
              </span>
              <p className="mt-0.5 text-[11px] text-[#BCAEFF]/85">
                {unlockedCount > 0
                  ? 'Use the eye icon on any row to show or hide a password, or Copy to copy it. Lock before leaving this screen.'
                  : 'Re-enter your admin password to unlock and inspect participant passwords here. Each unlock is audit logged.'}
              </p>
            </div>
          </div>

          {unlockedCount > 0 ? (
            <button
              type="button"
              onClick={handleLockPasswords}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 font-orbitron text-xs font-bold uppercase text-rose-300 hover:bg-rose-500/20"
            >
              <Lock className="h-3.5 w-3.5" />
              Lock &amp; Hide Passwords
            </button>
          ) : (
            <form onSubmit={(e) => void handleUnlockPasswords(e)} className="flex flex-wrap items-center gap-2">
              <input
                type="password"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                placeholder="Re-enter admin password"
                className="w-56 rounded-xl border border-[#8B75FF]/30 bg-[#090814] px-3 py-1.5 text-xs text-white placeholder:text-[#BCAEFF]/50 focus:border-[#FF9FCA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9FCA]/40"
              />
              <button
                type="submit"
                disabled={busy !== null}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#FF9FCA]/45 bg-[#C80858]/20 px-3.5 py-1.5 font-orbitron text-xs font-bold uppercase text-[#FF9FCA] hover:bg-[#C80858]/35 disabled:opacity-50"
              >
                {busy === 'unlock' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Unlock className="h-3.5 w-3.5" />}
                Unlock Passwords
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Search & Track Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#8B75FF]/25 bg-[#151126]/80 px-4 py-3 text-xs text-[#BCAEFF]">
        <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-[#BCAEFF]/60" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search username, participant, email, or team..."
            className="w-full rounded-lg border border-[#8B75FF]/30 bg-[#090814] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-[#BCAEFF]/45 focus:border-[#FF9FCA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9FCA]/40"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'all' | TeamCategory)}
          className="rounded-lg border border-[#8B75FF]/30 bg-[#090814] px-2.5 py-1.5 text-xs text-white"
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
              <th className="p-3.5">Password</th>
              <th className="p-3.5">Participant / Team</th>
              <th className="p-3.5">Credential Status</th>
              <th className="p-3.5">Platform Provisioning</th>
              <th className="p-3.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#8B75FF]/15">
            {visible.map((cred) => {
              const plaintext = revealedPasswords[cred.id];
              const isShown = Boolean(visibleRows[cred.id]);
              return (
                <tr key={cred.id}>
                  <td className="p-3.5">
                    <div className="flex items-center gap-1.5 font-mono font-semibold text-[#FF9FCA]">
                      <span>{cred.platform_username}</span>
                      <button
                        type="button"
                        onClick={() => void handleCopy(`user-${cred.id}`, cred.platform_username, 'username')}
                        title="Copy username"
                        className="rounded p-1 text-[#BCAEFF]/70 hover:bg-[#8B75FF]/15 hover:text-white"
                      >
                        {copiedId === `user-${cred.id}` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </td>

                  <td className="p-3.5">
                    {plaintext ? (
                      <div className="flex items-center gap-1.5 font-mono">
                        <span className="rounded bg-[#090814] px-2 py-1 text-emerald-300">
                          {isShown ? plaintext : '••••••••••••••••'}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleRowVisibility(cred.id)}
                          title={isShown ? 'Hide password' : 'Show password'}
                          className="rounded p-1 text-[#BCAEFF] hover:bg-[#8B75FF]/15 hover:text-white"
                        >
                          {isShown ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopy(`pw-${cred.id}`, plaintext, 'password')}
                          title="Copy password"
                          className="rounded p-1 text-[#BCAEFF] hover:bg-[#8B75FF]/15 hover:text-white"
                        >
                          {copiedId === `pw-${cred.id}` ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    ) : (
                      <span className="font-mono text-[#BCAEFF]/55" title="Unlock passwords above to inspect">
                        ••••••••••••••••
                      </span>
                    )}
                  </td>

                  <td className="p-3.5">
                    <div className="font-semibold text-white">{cred.participants?.full_name}</div>
                    <div className="text-[11px] text-[#BCAEFF]">
                      {cred.teams?.team_name} · {cred.teams?.registration_reference} ({cred.teams?.team_category})
                    </div>
                  </td>
                  <td className="p-3.5"><StatusBadge status={cred.credential_status} /></td>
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
              );
            })}
            {visible.length === 0 && (
              <tr>
                <td colSpan={6} className="p-8 text-center text-[#BCAEFF]">
                  No credentials found matching the current filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
