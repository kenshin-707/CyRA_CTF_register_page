import { useState } from 'react';
import { CheckCircle2, ExternalLink, XCircle } from 'lucide-react';
import type { PaymentRecord, PaymentStatus, TeamRecord } from '../../../../shared/types';
import { StatusBadge } from '../components/StatusBadge';
import { getSignedDocumentUrl, reviewTeamPaymentAndRegistration } from '../services/adminService';

export function PaymentsModule({
  teams,
  onReload,
  onNotice,
}: {
  teams: TeamRecord[];
  onReload: () => Promise<void>;
  onNotice: (type: 'ok' | 'err', text: string) => void;
}) {
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('pending_verification');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = teams.filter((t) =>
    statusFilter === 'all' ? true : t.payment_status === statusFilter
  );

  const openReceipt = async (team: TeamRecord) => {
    const payment = Array.isArray(team.payments) ? team.payments[0] : team.payments;
    if (!payment?.screenshot_path) {
      onNotice('err', 'Payment screenshot path missing.');
      return;
    }
    try {
      const url = await getSignedDocumentUrl('payment-screenshots', payment.screenshot_path);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Unable to open receipt');
    }
  };

  const quickVerify = async (team: TeamRecord, approve: boolean) => {
    setBusyId(team.id);
    try {
      await reviewTeamPaymentAndRegistration({
        teamId: team.id,
        paymentStatus: approve ? 'approved' : 'rejected',
        registrationStatus: approve ? 'approved' : 'rejected',
        notes: approve ? 'Verified in Payment Queue' : 'Rejected in Payment Queue',
      });
      onNotice('ok', `${team.registration_reference} payment ${approve ? 'approved' : 'rejected'}.`);
      await onReload();
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'Verification failed');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-orbitron text-xl font-bold text-white">Payment Verification</h2>
          <p className="text-xs text-[#BCAEFF]">
            Verify transaction IDs, ₹250-per-participant totals, and private payment screenshots.
          </p>
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | PaymentStatus)}
          className="rounded-xl border border-[#8B75FF]/30 bg-[#090814] px-3 py-2 text-xs text-white"
        >
          <option value="pending_verification">Pending Verification</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="all">All Payments</option>
        </select>
      </div>

      <div className="admin-panel overflow-x-auto rounded-2xl">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#8B75FF]/20 text-[11px] uppercase tracking-wider text-[#BCAEFF]">
              <th className="p-3.5">Ref / Team</th>
              <th className="p-3.5">Transaction ID</th>
              <th className="p-3.5">Expected Amount</th>
              <th className="p-3.5">Screenshot</th>
              <th className="p-3.5">Status / Verified</th>
              <th className="p-3.5 text-right">Decision</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#8B75FF]/15">
            {filtered.map((team) => {
              const payment = (
                Array.isArray(team.payments) ? team.payments[0] : team.payments
              ) as PaymentRecord | undefined;
              return (
                <tr key={team.id}>
                  <td className="p-3.5">
                    <div className="font-mono font-semibold text-[#FF9FCA]">{team.registration_reference}</div>
                    <div className="text-white">{team.team_name} ({team.team_category})</div>
                  </td>
                  <td className="p-3.5 font-mono text-white">{team.transaction_id}</td>
                  <td className="p-3.5">
                    <strong>₹{team.expected_amount_inr}</strong>{' '}
                    <span className="text-[#BCAEFF]">({team.team_size} × ₹250)</span>
                  </td>
                  <td className="p-3.5">
                    <button
                      type="button"
                      onClick={() => void openReceipt(team)}
                      className="inline-flex items-center gap-1 text-[#8B75FF] underline hover:text-[#FF9FCA]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      View Signed Receipt
                    </button>
                  </td>
                  <td className="p-3.5">
                    <StatusBadge status={team.payment_status} />
                    {payment?.verified_at && (
                      <div className="mt-1 text-[10px] text-[#BCAEFF]">
                        {new Date(payment.verified_at).toLocaleString()}
                      </div>
                    )}
                  </td>
                  <td className="p-3.5 text-right">
                    <div className="inline-flex gap-1.5">
                      <button
                        type="button"
                        disabled={busyId === team.id}
                        onClick={() => void quickVerify(team, true)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busyId === team.id}
                        onClick={() => void quickVerify(team, false)}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="p-8 text-center text-[#BCAEFF]">
                  No payments matching this filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
