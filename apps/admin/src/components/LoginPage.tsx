import { useState, type FormEvent } from 'react';
import { Loader2, Lock, ShieldAlert } from 'lucide-react';
import type { AdminUserRecord } from '../../../../shared/types';
import { isSupabaseConfigured } from '../lib/supabase';
import { signInAdmin } from '../services/adminService';

export function LoginPage({ onAuthenticated }: { onAuthenticated: (admin: AdminUserRecord) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const admin = await signInAdmin(email.trim(), password);
      setPassword('');
      onAuthenticated(admin);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#090814] px-4 py-12 text-[#F5F1FF]">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 20%, rgba(91,61,245,0.18), rgba(255,159,202,0.06) 40%, transparent 70%)',
        }}
      />

      <div className="admin-panel relative z-10 w-full max-w-md rounded-2xl p-8 shadow-2xl">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#FF9FCA]/40 bg-[#5B3DF5]/20 text-[#FF9FCA]">
            <Lock className="h-7 w-7" />
          </div>
          <p className="mt-4 font-orbitron text-[11px] font-bold uppercase tracking-[0.28em] text-[#FF9FCA]">
            CyRA CTF 1.0 · Security Operations
          </p>
          <h1 className="mt-1 font-orbitron text-2xl font-extrabold text-white">
            Administrator Portal
          </h1>
          <p className="mt-1.5 text-xs text-[#BCAEFF]">
            Authorized staff only. Access requires Supabase Auth and an active role in <code>admin_users</code>.
          </p>
        </div>

        {!isSupabaseConfigured && (
          <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in <code>apps/admin/.env</code> to enable authentication.
            </span>
          </div>
        )}

        {error && (
          <div className="mt-5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#BCAEFF]">
              Admin Email
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@sreesakthi.edu.in"
              className="admin-input mt-1.5"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#BCAEFF]">
              Password
            </label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="admin-input mt-1.5"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || !isSupabaseConfigured}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#5B3DF5] py-3 font-orbitron text-xs font-bold uppercase tracking-wider text-white transition hover:bg-[#8B75FF] disabled:opacity-50"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Authenticate Session
          </button>
        </form>
      </div>
    </div>
  );
}
