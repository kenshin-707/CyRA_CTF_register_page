import { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import type { TeamCategory, TeamRecord } from '../../lib/types';
import { StatusBadge } from '../components/StatusBadge';
import { exportRegistrationsToCsv } from '../services/adminService';

export function ParticipantsModule({
  category,
  teams,
}: {
  category: TeamCategory;
  teams: TeamRecord[];
}) {
  const [query, setQuery] = useState('');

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
              </tr>
            ))}
            {participants.length === 0 && (
              <tr>
                <td colSpan={6} className="p-8 text-center text-[#BCAEFF]">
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
