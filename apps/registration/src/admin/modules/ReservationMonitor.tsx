import { useEffect, useState } from 'react';
import {adminFetch} from '../services/adminHttp';

type Stats = {
  occupied: number;
  maximum: number;
  available: number;
  legacy: number;
  retention: number;
  ready: number;
  failed: number;
  recycled: number;
  recovery: number;
  fallbacks: number;
  lastSuccess: string | null;
  paused: boolean;
  enabled: boolean;
  reconciled: boolean;
  history: { at_time: string; code: string; attempt: number }[];
};

async function request(
  action: 'stats' | 'pause' | 'resume' | 'retry',
  signal?: AbortSignal,
): Promise<Stats> {
  const result = await adminFetch('/api/admin/reservations', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action }),
  });
  if (!result.ok) throw Error('Reservation request failed');
  return result.json();
}

export function ReservationMonitor({ onChange }: { onChange: () => Promise<void> }) {
  const [stats, setStats] = useState<Stats>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    request('stats', controller.signal)
      .then(setStats)
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, []);

  async function run(action: Parameters<typeof request>[0]) {
    setBusy(true);
    setError(false);
    try {
      setStats(await request(action));
      if (action !== 'stats') await onChange();
    } catch {
      setError(true);
      setStats(undefined);
    } finally {
      setBusy(false);
    }
  }
  const button =
    'rounded-lg border border-[#8B75FF]/50 px-3 py-2 hover:bg-[#8B75FF]/20 disabled:opacity-50';
  return (
    <section className="admin-panel space-y-4 rounded-2xl p-5 text-xs text-[#BCAEFF]" aria-busy={busy}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-orbitron text-sm font-bold text-white">Batch reservations</h3>
        <button className={button} disabled={busy} onClick={() => run('stats')}>
          Refresh
        </button>
      </div>
      {error && <p role="alert">Could not confirm reservation status. Refresh before making changes.</p>}
      {stats && (
        <>
          <p role="status">
            Cleanup {stats.paused ? 'paused' : stats.enabled ? 'enabled' : 'disabled'}
            {!stats.reconciled && ' · Legacy reconciliation required'}
          </p>
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {Object.entries({
              'Occupied / maximum': stats.occupied + ' / ' + stats.maximum,
              Available: stats.available,
              'Legacy holds': stats.legacy,
              'In retention': stats.retention,
              Ready: stats.ready,
              Recycled: stats.recycled,
              Failed: stats.failed,
              'Recovery required': stats.recovery,
              'Sequential fallbacks': stats.fallbacks,
              'Last worker run': stats.lastSuccess
                ? new Date(stats.lastSuccess).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', timeZoneName: 'short' })
                : 'None',
            }).map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd className="mt-1 font-semibold text-white">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-2">
            <button
              className={button}
              disabled={busy}
              onClick={() => run(stats.paused ? 'resume' : 'pause')}
            >
              {stats.paused ? 'Resume' : 'Pause'} recycling
            </button>
            <button className={button} disabled={busy || !stats.failed} onClick={() => run('retry')}>
              Retry eligible failures
            </button>
          </div>
          <details>
            <summary className="cursor-pointer">Recent errors ({stats.history.length})</summary>
            <ul>
              {stats.history.map((row, i) => (
                <li key={i}>
                  {new Date(row.at_time).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', timeZoneName: 'short' })} · {row.code} · Attempt {row.attempt}
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
    </section>
  );
}
