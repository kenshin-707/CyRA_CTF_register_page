import { useState, useEffect } from 'react';
import { adminFetch } from '../services/adminHttp';
type Order = {
  team_id: string;
  teams: { team_name: string; registration_reference: string };
  amount: number;
  reference: string;
  attempted_at: string | null;
  file_id: boolean | string | null;
  paid_at: string | null;
  completed_at: string | null;
};
export function PdfOrders() {
  const [orders, list] = useState<Order[]>([]);
  const [inventory, setInventory] = useState<{
    remaining: number;
    low: boolean;
    optimized: boolean;
  }>();
  const [error, setError] = useState('');
  const [key, setKey] = useState('');
  const [preview, setPreview] = useState('');
  const [challenge, setChallenge] = useState<{ action: string; id: string }>();
  const [busy, setBusy] = useState(false);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  async function request(action: string, id?: string, password?: string) {
    if (id && ['recover', 'finish'].includes(action) && !password) {
      setChallenge({ id, action });
      return;
    }
    if (action === 'inventory') setInventory(undefined);
    setChallenge(undefined);
    setError('');
    setKey('');
    setPreview('');
    setBusy(true);
    try {
      const response = await adminFetch('/api/pdf/admin', {
        method: 'POST',
        cache: 'no-store',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action, id, password }),
      });
      if (!response.ok)
        throw Error(
          action === 'inventory'
            ? 'Drive ID count unavailable. Check the inventory migration.'
            : 'Action failed. Check permissions and refresh the list.',
        );
      if (action === 'inventory') {
        setInventory(await response.json());
      } else if (action === 'view') setPreview(URL.createObjectURL(await response.blob()));
      else if (action === 'list') list(await response.json());
      else if (action === 'recover') setKey((await response.json()).key);
      else await request('list');
    } catch (e) {
      setError(
        e instanceof Error && e.message
          ? e.message
          : 'Action failed. Check permissions and refresh the list.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="admin-panel space-y-4 rounded-2xl p-5 text-sm text-white">
      <h3>Gateway registrations</h3>
      <p>
        Verify the team leader through a Discord ticket before recovery. Use Credentials and
        password verification to retrieve existing logins. Access is recorded in the audit trail.
      </p>
      <button disabled={busy} className="underline" onClick={() => request('list')}>
        Load or refresh registrations
      </button>
      <div className="space-y-2">
        <button
          type="button"
          disabled={busy}
          className="underline"
          onClick={() => request('inventory')}
        >
          Check unused Drive IDs
        </button>
        {inventory && (
          <p role="status" className={inventory.low ? 'text-amber-300' : ''}>
            {inventory.remaining} unused Drive IDs ·{' '}
            {inventory.optimized ? 'Optimized' : 'Standard'} uploads
            {inventory.low && ' · Low inventory. Provision another batch before the next rush.'}
          </p>
        )}
      </div>
      {challenge && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const value = new FormData(e.currentTarget).get('password');
            if (typeof value === 'string') void request(challenge.action, challenge.id, value);
          }}
        >
          <label className="block">
            Confirm {challenge.action} for{' '}
            {orders.find((o) => o.team_id === challenge.id)?.teams.registration_reference} with your
            administrator password
            <input
              className="block rounded p-2 text-black"
              required
              name="password"
              type="password"
              autoComplete="off"
            />
          </label>
          <button className="mr-4 underline">Confirm</button>
          <button type="button" onClick={() => setChallenge(undefined)}>
            Cancel
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {key && (
        <div className="break-all">
          Single-team resume code · replaces the original session
          <br />
          {key} <button onClick={() => setKey('')}>Dismiss</button>
        </div>
      )}
      {preview && (
        <>
          <button onClick={() => setPreview('')}>Close PDF</button>
          <iframe className="h-96 w-full" src={preview} title="Private college IDs" />
        </>
      )}
      {orders.map((o) => (
        <fieldset disabled={busy} key={o.team_id} className="space-y-2 break-words border-t pt-3">
          <strong>
            {o.teams.team_name} · {o.teams.registration_reference}
          </strong>
          <p>
            {o.reference} · ₹{o.amount} · {o.paid_at ? 'Verified ' + o.paid_at : 'Pending'}
          </p>
          <p>
            {o.completed_at
              ? 'Completed ' + o.completed_at
              : o.file_id
                ? 'Stored, awaiting completion'
                : o.attempted_at
                  ? 'Upload interrupted or in progress since ' + o.attempted_at
                  : 'Awaiting upload'}
          </p>
          <div className="flex gap-3 underline">
            {o.file_id && <button onClick={() => request('view', o.team_id)}>View PDF</button>}
            {!o.completed_at && o.paid_at && (
              <button onClick={() => request('recover', o.team_id)}>Issue resume code</button>
            )}
            {!o.completed_at && o.file_id && (
              <button onClick={() => request('finish', o.team_id)}>
                Finalize for manual recovery
              </button>
            )}
          </div>
        </fieldset>
      ))}
    </section>
  );
}
