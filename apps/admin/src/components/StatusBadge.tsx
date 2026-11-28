export function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    approved: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    email_sent: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    platform_account_provisioned: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    credentials_generated: 'bg-[#8B75FF]/20 text-[#BCAEFF] border-[#8B75FF]/40',
    pending_verification: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    pending: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    platform_account_pending: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    rejected: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    email_failed: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  };

  return (
    <span
      className={`inline-block rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
        styles[status] ?? 'border-slate-500/30 bg-slate-500/15 text-slate-300'
      }`}
    >
      {status}
    </span>
  );
}
