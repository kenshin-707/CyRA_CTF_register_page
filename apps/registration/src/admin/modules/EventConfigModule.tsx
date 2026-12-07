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
        registration_closes_at: config.registration_closes_at,
        award_venue: config.award_venue,
        payment_qr_path: config.payment_qr_path,
        payment_upi_id: config.payment_upi_id,
        payment_instructions: config.payment_instructions,
        ctf_platform_url: config.ctf_platform_url,
        contact_email: config.contact_email ?? 'contact.cyra.ctf@gmail.com',
        contact_phone: config.contact_phone ?? '',
      });
      setConfig(updated);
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
        No rows found in <code>public.event_config</code>. Run <code>supabase/seed/0001_event_config.sql</code> first.
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div>
        <h2 className="font-orbitron text-xl font-bold text-white">Event Configuration</h2>
        <p className="text-xs text-[#BCAEFF]">
          Manage live registration availability, January 2027 deadline, organizer contact details, payment QR path, and CTF platform URL.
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

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold uppercase text-[#BCAEFF]">
              Registration Closes (ISO Timestamp)
            </label>
            <input
              type="text"
              value={config.registration_closes_at}
              onChange={(e) => setConfig({ ...config, registration_closes_at: e.target.value })}
              className="admin-input mt-1.5 font-mono"
            />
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

          <div>
            <label className="block text-xs font-semibold uppercase text-[#BCAEFF]">
              Payment QR Path (default: /payment_qr.jpeg)
            </label>
            <input
              type="text"
              value={config.payment_qr_path}
              onChange={(e) => setConfig({ ...config, payment_qr_path: e.target.value })}
              className="admin-input mt-1.5 font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#BCAEFF]">
              Payment UPI ID
            </label>
            <input
              type="text"
              value={config.payment_upi_id ?? ''}
              onChange={(e) => setConfig({ ...config, payment_upi_id: e.target.value })}
              className="admin-input mt-1.5 font-mono"
            />
          </div>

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

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold uppercase text-[#BCAEFF]">
              Payment Instructions
            </label>
            <textarea
              rows={2}
              value={config.payment_instructions ?? ''}
              onChange={(e) => setConfig({ ...config, payment_instructions: e.target.value })}
              className="admin-input mt-1.5"
            />
          </div>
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
