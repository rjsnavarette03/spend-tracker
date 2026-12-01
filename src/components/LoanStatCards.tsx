import type { LoanPayments } from '../accounts';
import { fmtMoney } from '../format';

/**
 * "Loan payments" and "Left after loans" stat cards (Dashboard, Transactions).
 * Net counts only income and expenses, so loan payments (transfers) never
 * lower it although the money left; these show what's left after them. The
 * parent's stat grid takes `stat-grid-6` / `stat-grid-5` for the even rows.
 */
export function LoanStatCards({
  netCents,
  loans,
  emptyText,
}: {
  netCents: number;
  loans: LoanPayments;
  emptyText: string;
}) {
  const left = netCents - loans.totalCents;
  const sub =
    loans.count === 0
      ? emptyText
      : `${loans.count} payment${loans.count === 1 ? '' : 's'}` +
        (loans.feeCents > 0 ? ` · incl. ${fmtMoney(loans.feeCents)} fees` : '');
  return (
    <>
      <div className="stat-card">
        <div className="stat-label">Loan payments</div>
        <div className="stat-value">{fmtMoney(loans.totalCents)}</div>
        <div className="stat-sub">{sub}</div>
      </div>
      <div className="stat-card">
        <div className="stat-label">Left after loans</div>
        <div className={`stat-value ${left >= 0 ? 'green' : 'red'}`}>{fmtMoney(left)}</div>
        <div className="stat-sub">Net minus loan payments</div>
      </div>
    </>
  );
}
