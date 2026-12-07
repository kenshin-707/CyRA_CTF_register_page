import { useMemo, useState } from 'react';
import { Download, Search, Trash2 } from 'lucide-react';
import type { TeamCategory, TeamRecord } from '../../lib/types';
import { StatusBadge } from '../components/StatusBadge';
import { exportRegistrationsToCsv, removeParticipant } from '../services/adminService';

export function ParticipantsModule({
  category,
  teams,
  onReload,
  onNotice,
}: {
  category: TeamCategory;
  teams: TeamRecord[];
  onReload: () => Promise<void>;
  onNotice: (type: 'ok' | 'err', text: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [removingId, setRemovingId] = useState<string | null>(null);

  const scopedTeams = useMemo(
    () => teams.filter((t) => t.team_category === category),
    [teams, category]
  );

  const participants = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scopedTeams
      .flatMap((t) =>
        (t.participants ?? []).map((p) => ({
          ...p,
          team_name: t.team_name,
          team_size: t.participants?.length ?? t.team_size,
          registration_reference: t.registration_reference,
          registration_status: t.registration_status,
        }))
      )
      .filter(
        (p) =>
          !q ||
          p.full_name.toLowerCase().includes(q) ||
          p.ctf_username.toLowerCase().includes(q) ||
          p.email.toLowerCase().includes(q) ||
          p.team_name.toLowerCase().includes(q) ||
          p.college_name.toLowerCase().includes(q)
      );
  }, [scopedTeams, query]);

  const handleRemove = async (p: (typeof participants)[number]) => {
    const isLast = p.team_size <= 1;
    const confirmed = window.confirm(
      isLast
        ? `Remove ${p.full_name}? Since they are the only member of team "${p.team_name}", this will also delete the team, payment record, and all Drive photos.`
        : `Remove participant ${p.full_name} (@${p.ctf_username}) from "${p.team_name}"?\n\nThis will delete their participant record, credentials, and College ID photo.`
    );
    if (!confirmed) return;

    setRemovingId(p.id);
    try {
      const res = await removeParticipant(p.id);
      if (res.driveCleanupWarning) {
        onNotice('ok', `Removed ${p.full_name} from database (${res.driveCleanupWarning}).`);
      } else {
        onNotice(
          'ok',
          `Removed ${p.full_name}${res.teamDeleted ? ' and team' : ''} (trashed ${res.trashedDriveFiles} Drive file(s)).`
        );
      }
      await onReload();
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Failed to remove participant');
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-orbitron text-xl font-bold text-white">
            {category === 'internal' ? 'Internal Participants' : 'External Participants'}
          </h2>
          <p className="text-xs text-[#BCAEFF]">
            {category === 'internal'
              ? 'Registered Sree Sakthi Engineering College (Internal) participants.'
              : 'Registered inter-college External participants for CyRA CTF 1.0.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            exportRegistrationsToCsv(scopedTeams, `cyra-ctf-${category}-participants`)
          }
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#8B75FF]/35 px-3.5 py-2 text-xs font-semibold text-[#BCAEFF] hover:border-[#FF9FCA] hover:text-[#FF9FCA]"
        >
          <Download className="h-3.5 w-3.5" />
          Export {category} CSV
        </button>
      </div>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#BCAEFF]/60" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search ${category} participants...`}
          className="admin-input pl-9"
        />
      </div>

      <div className="admin-panel overflow-x-auto rounded-2xl">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#8B75FF]/20 text-[11px] uppercase tracking-wider text-[#BCAEFF]">
              <th className="p-3.5">Name</th>
              <th className="p-3.5">CTF Username</th>
              <th className="p-3.5">Team</th>
              <th className="p-3.5">College</th>
              <th className="p-3.5">Email / Phone</th>
              <th className="p-3.5">Status</th>
              <th className="p-3.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#8B75FF]/15">
            {participants.map((p) => (
              <tr key={p.id}>
                <td className="p-3.5 font-semibold text-white">
                  {p.full_name} {p.is_leader ? '★' : ''}
                </td>
                <td className="p-3.5 font-mono text-[#FF9FCA]">@{p.ctf_username}</td>
                <td className="p-3.5">
                  <div className="text-white">{p.team_name}</div>
                  <div className="font-mono text-[11px] text-[#BCAEFF]">{p.registration_reference}</div>
                </td>
                <td className="p-3.5 text-[#BCAEFF]">{p.college_name}</td>
                <td className="p-3.5">
                  <div>{p.email}</div>
                  <div className="text-[#BCAEFF]">{p.phone_number}</div>
                </td>
                <td className="p-3.5"><StatusBadge status={p.registration_status} /></td>
                <td className="p-3.5 text-right">
                  <button
                    type="button"
                    disabled={removingId === p.id}
                    onClick={() => void handleRemove(p)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </td>
              </tr>
            ))}
            {participants.length === 0 && (
              <tr>
                <td colSpan={7} className="p-8 text-center text-[#BCAEFF]">
                  No {category} participants registered yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
