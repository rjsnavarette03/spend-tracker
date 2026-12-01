import type { Account, Transfer } from '../shared/types';

/**
 * Archived = a settled account the user put away: hidden from the account
 * lists and from pickers for new entries, its history untouched. One that
 * somehow carries a balance again (an edited old entry, say) counts as
 * active, so no money or debt is ever hidden. New activity on an archived
 * account restores it server-side.
 */
export function isArchived(a: Account): boolean {
  return a.archivedAt !== null && a.balanceCents === 0;
}

/** 'Oct 29, 2026' from archivedAt ('YYYY-MM-DD HH:MM:SS', server time). */
export function archivedOnLabel(a: Account): string {
  if (a.archivedAt === null) return '';
  const [y, m, d] = a.archivedAt.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export interface LoanPayments {
  totalCents: number; // amounts + fees
  feeCents: number;
  count: number;
}

/**
 * Loan payments dated from..to (inclusive): transfers INTO a loan account,
 * counted with their fee, since the fee left the paying account too. They
 * aren't spending (what the loan paid for was counted when it was bought), so
 * reports leave them out; the Dashboard shows them beside Net instead, so
 * what's left after paying debts is visible. A move from one loan to another
 * (refinancing) pays nothing off, and a payment whose loan was deleted can't
 * be recognized, so neither counts. Credit card payments don't count either:
 * card purchases are already expenses when charged.
 */
export function loanPayments(
  transfers: Transfer[],
  accounts: Account[],
  from: string,
  to: string
): LoanPayments {
  const typeOf = new Map(accounts.map((a) => [a.id, a.type]));
  const out: LoanPayments = { totalCents: 0, feeCents: 0, count: 0 };
  for (const tr of transfers) {
    if (tr.date < from || tr.date > to) continue;
    if (tr.toAccountId === null || typeOf.get(tr.toAccountId) !== 'loan') continue;
    if (tr.fromAccountId !== null && typeOf.get(tr.fromAccountId) === 'loan') continue;
    out.totalCents += tr.amountCents + tr.feeCents;
    out.feeCents += tr.feeCents;
    out.count += 1;
  }
  return out;
}

/** Whether the loan payment cards belong on screen even with no payment yet. */
export function hasActiveLoan(accounts: Account[]): boolean {
  return accounts.some((a) => a.type === 'loan' && !isArchived(a));
}
