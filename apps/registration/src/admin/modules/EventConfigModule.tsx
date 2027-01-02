import { freshSchema } from '../../registration/pdfMode';
import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, Save } from 'lucide-react';
import type { EventConfig } from '../../lib/types';
import { fetchEventConfig, updateEventConfig } from '../services/adminService';

export function EventConfigModule({
  onNotice,
}: {
  onNotice: (type: 'ok' | 'err', text: string) => void;
}) {
  const [config, setConfig] = useState<EventConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const cfg = await fetchEventConfig();
        setConfig(cfg);
      } catch (err) {
        onNotice('err', err instanceof Error ? err.message : 'Unable to load event_config');
      } finally {
        setLoading(false);
      }
    })();
  }, [onNotice]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setSaving(true);
    try {
      const updated = await updateEventConfig(config.id, {
        registration_open: config.registration_open,
        award_venue: config.award_venue,
        payment_qr_path: config.payment_qr_path,
        payment_upi_id: config.payment_upi_id,
        payment_instructions: config.payment_instructions,
        ctf_platform_url: config.ctf_platform_url,
        contact_email: config.contact_email ?? 'contact.cyra.ctf@gmail.com',
        contact_phone: config.contact_phone ?? '',
        discord_invite_url: config.discord_invite_url ?? '',
        student_coordinator_1_name: config.student_coordinator_1_name ?? '',
        student_coordinator_1_phone: config.student_coordinator_1_phone ?? '',
        student_coordinator_1_email: config.student_coordinator_1_email ?? '',
        student_coordinator_2_name: config.student_coordinator_2_name ?? '',
        student_coordinator_2_phone: config.student_coordinator_2_phone ?? '',
        student_coordinator_2_email: config.student_coordinator_2_email ?? '',
        staff_coordinator_name: config.staff_coordinator_name ?? '',
        staff_coordinator_phone: config.staff_coordinator_phone ?? '',
        staff_coordinator_email: config.staff_coordinator_email ?? '',
      });
      setConfig(updated);
      if(typeof BroadcastChannel==='function'){
        const channel=new BroadcastChannel('cyra-schedule');
        channel.postMessage({kind:'settings',revision:Date.parse((updated as EventConfig & {updated_at:string}).updated_at)});
        channel.close();
      }
      onNotice('ok', 'Event configuration updated in Supabase.');
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Failed to update event_config');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="py-12 text-center text-xs text-[#BCAEFF]">Loading event_config...</div>;
  }

  if (!config) {
    return (
      <div className="admin-panel rounded-2xl p-6 text-sm text-amber-200">
        No rows found in <code>public.event_config</code>. Run <code>{freshSchema ? 'supabase/fresh/0002_event_config.sql' : 'supabase/seed/0001_event_config.sql'}</code> first.
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div>
        <h2 className="font-orbitron text-xl font-bold text-white">Event Configuration</h2>
        <p className="text-xs text-[#BCAEFF]">
          Manage live registration availability, schedule in Timeline Management, organizer contact details, and CTF platform URL.
        </p>
      </div>

      <div className="admin-panel space-y-5 rounded-2xl p-6">
        <div className="flex items-center justify-between rounded-xl border border-[#8B75FF]/20 bg-[#090814]/60 p-4">
          <div>
            <div className="text-sm font-semibold text-white">Registration Availability</div>
            <div className="text-xs text-[#BCAEFF]">
              Controls whether new teams can submit via <code>/register</code>.
            </div>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold">
            <input
              type="checkbox"
              checked={config.registration_open}
              onChange={(e) => setConfig({ ...config, registration_open: e.target.checked })}
              className="h-4 w-4 accent-[#FF9FCA]"
            />
            {config.registration_open ? 'OPEN' : 'CLOSED'}
          </label>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-[#8B75FF]/20 bg-[#090814]/60 p-4">
          <div>
            <div className="text-sm font-semibold text-white">Outgoing Emails (Production Mode)</div>
            <div className="text-xs text-[#BCAEFF]">
              Manage the delivery switch in Email Delivery after verifying the relay.
            </div>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold">
            <input
              type="checkbox" disabled
              checked={Boolean(config.outgoing_emails_enabled)}
              onChange={(e) =>
                setConfig({ ...config, outgoing_emails_enabled: e.target.checked })
              }
              className="h-4 w-4 accent-[#FF9FCA]"
            />
            {config.outgoing_emails_enabled ? 'ENABLED (LIVE)' : 'PAUSED'}
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold uppercase text-[#BCAEFF]">
              Registration dates and times are managed in Timeline Management (IST).
            </label>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#BCAEFF]">
              Award Ceremony Venue
            </label>
            <input
              type="text"
              value={config.award_venue}
              onChange={(e) => setConfig({ ...config, award_venue: e.target.value })}
              className="admin-input mt-1.5"
            />
          </div>

          {!freshSchema && (<div>
            <label className="block text-xs font-semibold uppercase text-[#BCAEFF]">
              Payment QR Path (default: /payment_qr.jpeg)
            </label>
            <input
              type="text"
              value={config.payment_qr_path}
              onChange={(e) => setConfig({ ...config, payment_qr_path: e.target.value })}
              className="admin-input mt-1.5 font-mono"
            />
          </div>)}

          {!freshSchema && (<div>
            <label className="block text-xs font-semibold uppercase text-[#BCAEFF]">
              Payment UPI ID
            </label>
            <input
              type="text"
              value={config.payment_upi_id ?? ''}
              onChange={(e) => setConfig({ ...config, payment_upi_id: e.target.value })}
              className="admin-input mt-1.5 font-mono"
            />
          </div>)}

          <div>
            <label className="block text-xs font-semibold uppercase text-[#BCAEFF]">
              Organizer Contact Email
            </label>
            <input
              type="email"
              value={config.contact_email ?? 'contact.cyra.ctf@gmail.com'}
              onChange={(e) => setConfig({ ...config, contact_email: e.target.value })}
              placeholder="contact.cyra.ctf@gmail.com"
              className="admin-input mt-1.5"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#BCAEFF]">
              Organizer Phone Number(s)
            </label>
            <input
              type="text"
              value={config.contact_phone ?? ''}
              onChange={(e) => setConfig({ ...config, contact_phone: e.target.value })}
              placeholder="+91 98765 43210"
              className="admin-input mt-1.5 font-mono"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold uppercase text-[#BCAEFF]">
              Official Discord Invite URL
            </label>
            <input
              type="url"
              value={config.discord_invite_url ?? ''}
              onChange={(e) => setConfig({ ...config, discord_invite_url: e.target.value })}
              placeholder="https://discord.gg/your-invite-code"
              className="admin-input mt-1.5 font-mono"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold uppercase text-[#BCAEFF]">
              CTF Platform URL (optional)
            </label>
            <input
              type="text"
              value={config.ctf_platform_url ?? ''}
              onChange={(e) => setConfig({ ...config, ctf_platform_url: e.target.value || null })}
              placeholder="https://ctf.cyracommunity.org"
              className="admin-input mt-1.5 font-mono"
            />
          </div>

          <div className="sm:col-span-2 rounded-xl border border-[#8B75FF]/20 bg-[#090814]/50 p-4 space-y-4">
            <div className="font-orbitron text-xs font-bold uppercase tracking-wider text-[#FF9FCA]">
              Coordinators Directory (/contact)
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                type="text"
                value={config.student_coordinator_1_name ?? ''}
                onChange={(e) => setConfig({ ...config, student_coordinator_1_name: e.target.value })}
                placeholder="Student Coordinator 1 Name"
                className="admin-input text-xs"
              />
              <input
                type="text"
                value={config.student_coordinator_1_phone ?? ''}
                onChange={(e) => setConfig({ ...config, student_coordinator_1_phone: e.target.value })}
                placeholder="Student Coord 1 Phone"
                className="admin-input font-mono text-xs"
              />
              <input
                type="email"
                value={config.student_coordinator_1_email ?? ''}
                onChange={(e) => setConfig({ ...config, student_coordinator_1_email: e.target.value })}
                placeholder="Student Coord 1 Email"
                className="admin-input text-xs"
              />
              <input
                type="text"
                value={config.student_coordinator_2_name ?? ''}
                onChange={(e) => setConfig({ ...config, student_coordinator_2_name: e.target.value })}
                placeholder="Student Coordinator 2 Name"
                className="admin-input text-xs"
              />
              <input
                type="text"
                value={config.student_coordinator_2_phone ?? ''}
                onChange={(e) => setConfig({ ...config, student_coordinator_2_phone: e.target.value })}
                placeholder="Student Coord 2 Phone"
                className="admin-input font-mono text-xs"
              />
              <input
                type="email"
                value={config.student_coordinator_2_email ?? ''}
                onChange={(e) => setConfig({ ...config, student_coordinator_2_email: e.target.value })}
                placeholder="Student Coord 2 Email"
                className="admin-input text-xs"
              />
              <input
                type="text"
                value={config.staff_coordinator_name ?? ''}
                onChange={(e) => setConfig({ ...config, staff_coordinator_name: e.target.value })}
                placeholder="Staff Coordinator Name"
                className="admin-input text-xs"
              />
              <input
                type="text"
                value={config.staff_coordinator_phone ?? ''}
                onChange={(e) => setConfig({ ...config, staff_coordinator_phone: e.target.value })}
                placeholder="Staff Coord Phone"
                className="admin-input font-mono text-xs"
              />
              <input
                type="email"
                value={config.staff_coordinator_email ?? ''}
                onChange={(e) => setConfig({ ...config, staff_coordinator_email: e.target.value })}
                placeholder="Staff Coord Email"
                className="admin-input text-xs"
              />
            </div>
          </div>

          {!freshSchema && (<div className="sm:col-span-2">
            <label className="block text-xs font-semibold uppercase text-[#BCAEFF]">
              Payment Instructions
            </label>
            <textarea
              rows={2}
              value={config.payment_instructions ?? ''}
              onChange={(e) => setConfig({ ...config, payment_instructions: e.target.value })}
              className="admin-input mt-1.5"
            />
          </div>)}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-[#5B3DF5] px-5 py-2.5 font-orbitron text-xs font-bold uppercase text-white hover:bg-[#8B75FF] disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save Configuration
        </button>
      </div>
    </form>
  );
}
