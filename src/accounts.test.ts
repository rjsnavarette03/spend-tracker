import { describe, expect, it } from 'vitest';
import type { Account, AccountType, Transfer } from '../shared/types';
import { loanPayments } from './accounts';

// Loan payments for the Dashboard's "Left after loans" card.

function account(id: number, type: AccountType): Account {
  return {
    id,
    name: `Account ${id}`,
    type,
    color: '#888888',
    image: null,
    dueDay: null,
    dueDay2: null,
    creditLimitCents: null,
    statementDay: null,
    interestRateBp: null,
    openingBalanceCents: 0,
    balanceCents: 0,
    archivedAt: null,
    txCount: 0,
    transferCount: 0,
  };
}

let nextId = 1;
function transfer(from: number | null, to: number | null, amountCents: number, date: string, feeCents = 0): Transfer {
  return {
    id: nextId++,
    fromAccountId: from,
    toAccountId: to,
    amountCents,
    feeCents,
    date,
    time: null,
    note: '',
    fromName: null,
    fromColor: null,
    toName: null,
    toColor: null,
  };
}

const BANK = 1;
const WALLET = 2;
const CARD = 3;
const LOAN = 4;
const LOAN2 = 5;
const accounts = [account(BANK, 'debit'), account(WALLET, 'debit'), account(CARD, 'credit'), account(LOAN, 'loan'), account(LOAN2, 'loan')];

describe('loanPayments', () => {
  it('adds up payments into loans with their fees, inside the dates only', () => {
    const transfers = [
      transfer(BANK, LOAN, 500000, '2026-11-01', 1500),
      transfer(WALLET, LOAN2, 250000, '2026-11-30'),
      transfer(BANK, LOAN, 500000, '2026-10-31'), // before
      transfer(BANK, LOAN, 500000, '2026-12-01'), // after
    ];
    expect(loanPayments(transfers, accounts, '2026-11-01', '2026-11-30')).toEqual({
      totalCents: 751500,
      feeCents: 1500,
      count: 2,
    });
  });

  it('counts a loan paid from a credit card or a deleted account', () => {
    const transfers = [transfer(CARD, LOAN, 100000, '2026-11-10'), transfer(null, LOAN, 20000, '2026-11-11')];
    expect(loanPayments(transfers, accounts, '2026-11-01', '2026-11-30').totalCents).toBe(120000);
  });

  it('leaves out card payments, moves, borrows, loan-to-loan moves and deleted loans', () => {
    const transfers = [
      transfer(BANK, CARD, 300000, '2026-11-05'), // card payment: purchases already counted
      transfer(BANK, WALLET, 100000, '2026-11-06'), // move between own accounts
      transfer(LOAN, BANK, 1000000, '2026-11-07'), // borrow
      transfer(LOAN, null, 50000, '2026-11-08'), // borrow, not deposited
      transfer(LOAN2, LOAN, 400000, '2026-11-09'), // refinancing
      transfer(BANK, null, 70000, '2026-11-10'), // target deleted
    ];
    expect(loanPayments(transfers, accounts, '2026-11-01', '2026-11-30')).toEqual({
      totalCents: 0,
      feeCents: 0,
      count: 0,
    });
  });
});
