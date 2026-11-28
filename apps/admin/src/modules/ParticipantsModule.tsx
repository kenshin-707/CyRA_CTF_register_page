import { useMemo, useState } from 'react';
import { Award, Download, Search } from 'lucide-react';
import type { InternalAwardRecord, TeamCategory, TeamRecord } from '../../../../shared/types';
import { StatusBadge } from '../components/StatusBadge';
import { createInternalAward, exportRegistrationsToCsv } from '../services/adminService';

export function ParticipantsModule({
  category,
  teams,
  internalAwards,
  onReload,
  onNotice,
}: {
  category: TeamCategory;
  teams: TeamRecord[];
  internalAwards: InternalAwardRecord[];
  onReload: () => Promise<void>;
  onNotice: (type: 'ok' | 'err', text: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [awardTitle, setAwardTitle] = useState('');
  const [awardPrize, setAwardPrize] = useState('');
  const [awardTeamId, setAwardTeamId] = useState('');
  const [busy, setBusy] = useState(false);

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

  const handleAddAward = async () => {
    if (!awardTitle.trim()) return;
    setBusy(true);
    try {
      await createInternalAward({
        award_title: awardTitle.trim(),
        prize_details: awardPrize.trim(),
        team_id: awardTeamId || null,
      });
      setAwardTitle('');
      setAwardPrize('');
      setAwardTeamId('');
      onNotice('ok', 'Internal award saved.');
      await onReload();
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Unable to save internal award');
    } finally {
      setBusy(false);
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
              ? 'Sree Sakthi Engineering College participants and dedicated internal awards.'
              : 'Inter-college external participants registered for CyRA CTF 1.0.'}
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

      {category === 'internal' && (
        <div className="admin-panel rounded-2xl p-5">
          <div className="flex items-center gap-2 font-orbitron text-sm font-bold text-white">
            <Award className="h-4 w-4 text-[#FF9FCA]" />
            Dedicated Internal Awards
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-4">
            <input
              type="text"
              value={awardTitle}
              onChange={(e) => setAwardTitle(e.target.value)}
              placeholder="Award Title"
              className="admin-input"
            />
            <input
              type="text"
              value={awardPrize}
              onChange={(e) => setAwardPrize(e.target.value)}
              placeholder="Prize / Trophy Details"
              className="admin-input"
            />
            <select
              value={awardTeamId}
              onChange={(e) => setAwardTeamId(e.target.value)}
              className="rounded-xl border border-[#8B75FF]/30 bg-[#090814] px-3 py-2 text-xs text-white"
            >
              <option value="">Assign Internal Team (optional)</option>
              {scopedTeams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.team_name} ({t.registration_reference})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAddAward()}
              className="rounded-xl bg-[#5B3DF5] px-4 py-2 font-orbitron text-xs font-bold uppercase text-white hover:bg-[#8B75FF]"
            >
              Add Award
            </button>
          </div>
          {internalAwards.length > 0 && (
            <div className="mt-4 space-y-2 text-xs">
              {internalAwards.map((aw) => (
                <div
                  key={aw.id}
                  className="flex items-center justify-between rounded-xl border border-[#8B75FF]/15 bg-[#090814]/60 px-3.5 py-2"
                >
                  <span className="font-semibold text-white">{aw.award_title}</span>
                  <span className="text-[#BCAEFF]">{aw.prize_details || 'Pending assignment'}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
