import { useEffect } from 'react';
import type { EventConfig, PublicRegistrationStats } from '../lib/types';
import { RegistrationWizard } from '../registration/RegistrationWizard';

export function RegisterPage({
  config,
  stats,
}: {
  config: EventConfig;
  stats: PublicRegistrationStats | null;
}) {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  return (
    <div className="relative z-20 mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-8">
        <p className="font-mono text-xs font-medium text-slate-800 dark:text-[#D5D1E4]">
          CyRA CTF 1.0 · January 2027
        </p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900 dark:text-[#F5F1FF] sm:text-3xl">
          Team registration
        </h1>
        <p className="mt-1.5 text-sm text-slate-800 dark:text-[#D5D1E4]">
          Five steps · 1 to 4 members · ₹250 per participant
        </p>
      </div>

      <RegistrationWizard config={config} stats={stats} />
    </div>
  );
}
