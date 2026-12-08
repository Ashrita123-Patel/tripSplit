import { describe, expect, it } from 'vitest';
import {
  formatMinorCurrency,
  fromMinorUnits,
  toMinorUnits,
} from '../currency';
import {
  getAutoSplitMemberIds,
  getDefaultEligibleMemberIds,
  isMemberEligibleForExpense,
} from '../eligibility';
import {
  computeEqualSplits,
  validateExactSplits,
} from '../splits';
import {
  computeMemberBalances,
  computeTripAnalytics,
  simplifyDebts,
} from '../settlement';
import { createDemoSeedData } from '@/lib/db/demoSeed';
import type { Expense, TripMember } from '@/types/trip';

function makeMember(
  id: string,
  name: string,
  joinedAt: string,
  leftAt: string | null = null
): TripMember {
  return {
    id,
    trip_id: 'trip-1',
    display_name: name,
    role: 'member',
    status: leftAt ? 'left' : 'active',
    joined_at: joinedAt,
    left_at: leftAt,
    avatar_color: '#4F46E5',
    version: 1,
    created_at: joinedAt,
  };
}

describe('Currency minor-unit helpers', () => {
  it('converts decimal currency to exact integer minor units and back', () => {
    expect(toMinorUnits(9000, 'INR')).toBe(900000);
    expect(toMinorUnits('123.45', 'USD')).toBe(12345);
    expect(fromMinorUnits(12345, 'USD')).toBe(123.45);
    expect(formatMinorCurrency(900000, 'INR', { compactZeroDecimals: true })).toBe('₹9,000');
  });
});

describe('Late-joiner & early-leaver eligibility', () => {
  const aman = makeMember('m1', 'Aman', '2026-12-01T08:00:00Z');
  const neha = makeMember('m2', 'Neha', '2026-12-04T09:00:00Z');
  const karan = makeMember('m3', 'Karan', '2026-12-01T08:00:00Z', '2026-12-03T15:00:00Z');

  it('excludes late joiner from earlier expenses by default', () => {
    expect(isMemberEligibleForExpense(neha, '2026-12-02T20:30:00Z')).toEqual({
      eligible: false,
      reason: 'not_joined_yet',
    });
    // Eligible on and after join date (both date-only and after join timestamp)
    expect(isMemberEligibleForExpense(neha, '2026-12-04').eligible).toBe(true);
    expect(isMemberEligibleForExpense(neha, '2026-12-04T11:00:00Z').eligible).toBe(true);
  });

  it('excludes early leaver from expenses after exit timestamp', () => {
    expect(isMemberEligibleForExpense(karan, '2026-12-03T11:00:00Z').eligible).toBe(true);
    expect(isMemberEligibleForExpense(karan, '2026-12-03T18:00:00Z')).toEqual({
      eligible: false,
      reason: 'already_left',
    });
    expect(isMemberEligibleForExpense(karan, '2026-12-04').eligible).toBe(false);
  });

  it('returns only eligible member IDs for a given expense date', () => {
    const eligibleDay2 = getDefaultEligibleMemberIds([aman, neha, karan], '2026-12-02T12:00:00Z');
    expect(eligibleDay2).toEqual(['m1', 'm3']);

    const eligibleDay4 = getDefaultEligibleMemberIds([aman, neha, karan], '2026-12-04T12:00:00Z');
    expect(eligibleDay4).toEqual(['m1', 'm2']);
  });

  it('auto-resolves equal split participants when none are selected', () => {
    // Before Neha joins -> splits among eligible members (Aman, Karan)
    expect(getAutoSplitMemberIds([aman, neha, karan], '2026-12-02T12:00:00Z', 'm1')).toEqual([
      'm1',
      'm3',
    ]);
    // Same-day expense earlier than exact join hour falls back to same-day joiners, still excluding later-day joiners
    expect(getAutoSplitMemberIds([aman, neha], '2026-12-01T06:00:00Z', 'm1')).toEqual(['m1']);
  });
});

describe('Deterministic splits & exact rounding', () => {
  it('handles uneven splits so total matches expense amount exactly', () => {
    const splits3 = computeEqualSplits(10000, ['a', 'b', 'c'], { paidByMemberId: 'a' });
    expect(splits3.reduce((s, x) => s + x.share_minor, 0)).toBe(10000);
    expect(splits3.map((x) => x.share_minor).sort()).toEqual([3333, 3333, 3334]);

    const splits7 = computeEqualSplits(100, ['1', '2', '3', '4', '5', '6', '7']);
    expect(splits7.reduce((s, x) => s + x.share_minor, 0)).toBe(100);
  });

  it('validates exact splits strictly against total amount', () => {
    expect(() =>
      validateExactSplits(1000, [
        { member_id: 'a', share_minor: 500 },
        { member_id: 'b', share_minor: 400 },
      ])
    ).toThrow(/does not match/i);

    const valid = validateExactSplits(1000, [
      { member_id: 'a', share_minor: 700 },
      { member_id: 'b', share_minor: 300 },
    ]);
    expect(valid).toHaveLength(2);
  });
});

describe('Balances, self-share exclusion & circular debt simplification', () => {
  const a = makeMember('a', 'Alice', '2026-12-01T00:00:00Z');
  const b = makeMember('b', 'Bob', '2026-12-01T00:00:00Z');
  const c = makeMember('c', 'Charlie', '2026-12-01T00:00:00Z');

  it('excludes payer own share from owed amount and only affects split participants', () => {
    const exp: Expense = {
      id: 'e1',
      trip_id: 'trip-1',
      title: 'Lunch',
      amount_minor: 30000,
      category: 'food',
      expense_at: '2026-12-01T12:00:00Z',
      paid_by_member_id: 'a',
      split_type: 'equal',
      is_fixed_upfront: false,
      admin_override_eligibility: false,
      notes: '',
      created_by_member_id: 'a',
      version: 1,
      created_at: '2026-12-01T12:00:00Z',
      updated_at: '2026-12-01T12:00:00Z',
      splits: [
        { id: 's1', expense_id: 'e1', member_id: 'a', share_minor: 15000, is_explicit_override: false },
        { id: 's2', expense_id: 'e1', member_id: 'b', share_minor: 15000, is_explicit_override: false },
      ],
    };

    const balances = computeMemberBalances([a, b, c], [exp]);
    expect(balances.find((x) => x.member_id === 'a')?.net_balance_minor).toBe(15000);
    expect(balances.find((x) => x.member_id === 'b')?.net_balance_minor).toBe(-15000);
    expect(balances.find((x) => x.member_id === 'c')?.net_balance_minor).toBe(0);
  });

  it('collapses equal circular debts A -> B -> C -> A to zero transfers', () => {
    const makePairExpense = (id: string, payer: string, consumer: string, amount: number): Expense => ({
      id,
      trip_id: 'trip-1',
      title: id,
      amount_minor: amount,
      category: 'other',
      expense_at: '2026-12-01T12:00:00Z',
      paid_by_member_id: payer,
      split_type: 'exact',
      is_fixed_upfront: false,
      admin_override_eligibility: false,
      notes: '',
      created_by_member_id: payer,
      version: 1,
      created_at: '2026-12-01T12:00:00Z',
      updated_at: '2026-12-01T12:00:00Z',
      splits: [
        { id: `${id}-s`, expense_id: id, member_id: consumer, share_minor: amount, is_explicit_override: false },
      ],
    });

    const equalCycle = [
      makePairExpense('e1', 'a', 'b', 10000),
      makePairExpense('e2', 'b', 'c', 10000),
      makePairExpense('e3', 'c', 'a', 10000),
    ];

    const balances = computeMemberBalances([a, b, c], equalCycle);
    expect(simplifyDebts(balances)).toEqual([]);
  });

  it('simplifies unequal circular debts into minimum transactions', () => {
    const makePairExpense = (id: string, payer: string, consumer: string, amount: number): Expense => ({
      id,
      trip_id: 'trip-1',
      title: id,
      amount_minor: amount,
      category: 'other',
      expense_at: '2026-12-01T12:00:00Z',
      paid_by_member_id: payer,
      split_type: 'exact',
      is_fixed_upfront: false,
      admin_override_eligibility: false,
      notes: '',
      created_by_member_id: payer,
      version: 1,
      created_at: '2026-12-01T12:00:00Z',
      updated_at: '2026-12-01T12:00:00Z',
      splits: [
        { id: `${id}-s`, expense_id: id, member_id: consumer, share_minor: amount, is_explicit_override: false },
      ],
    });

    // B owes A 300, C owes B 200, A owes C 100 => net: A=+200, B=-100, C=-100
    const cycle = [
      makePairExpense('e1', 'a', 'b', 30000),
      makePairExpense('e2', 'b', 'c', 20000),
      makePairExpense('e3', 'c', 'a', 10000),
    ];

    const balances = computeMemberBalances([a, b, c], cycle);
    const transfers = simplifyDebts(balances);
    expect(transfers).toHaveLength(2);
    expect(transfers.reduce((sum, t) => sum + t.amount_minor, 0)).toBe(20000);
    expect(transfers.every((t) => t.to_member_id === 'a')).toBe(true);
  });

  it('computes exact end-of-trip analytics for the Rajasthan Demo Trip', () => {
    const demo = createDemoSeedData();
    const analytics = computeTripAnalytics(demo.members, demo.expenses);

    // 9000 + 2700 + 2400 + 1200 + 1800 = 17100 INR = 1710000 paise
    expect(analytics.total_spend_minor).toBe(1710000);
    expect(analytics.fixed_upfront_minor).toBe(1170000);

    // Net balances sum strictly to 0
    const netSum = analytics.balances.reduce((s, b) => s + b.net_balance_minor, 0);
    expect(netSum).toBe(0);

    // Transfers settle every creditor/debtor in <= N-1 steps
    expect(analytics.transfers.length).toBeLessThanOrEqual(demo.members.length - 1);
    const amanNet = analytics.balances.find((b) => b.display_name === 'Aman')?.net_balance_minor;
    const totalToAman = analytics.transfers
      .filter((t) => t.to_name === 'Aman')
      .reduce((s, t) => s + t.amount_minor, 0);
    expect(totalToAman).toBe(amanNet);
  });

  it('reflects marked-paid settlement payments in running member balances', () => {
    const exp: Expense = {
      id: 'e-settle',
      trip_id: 'trip-1',
      title: 'Hotel',
      amount_minor: 100000,
      category: 'stay',
      expense_at: '2026-12-01T12:00:00Z',
      paid_by_member_id: 'a',
      split_type: 'equal',
      is_fixed_upfront: false,
      admin_override_eligibility: false,
      notes: '',
      created_by_member_id: 'a',
      version: 1,
      created_at: '2026-12-01T12:00:00Z',
      updated_at: '2026-12-01T12:00:00Z',
      splits: [
        { id: 's1', expense_id: 'e-settle', member_id: 'a', share_minor: 33333, is_explicit_override: false },
        { id: 's2', expense_id: 'e-settle', member_id: 'b', share_minor: 33333, is_explicit_override: false },
        { id: 's3', expense_id: 'e-settle', member_id: 'c', share_minor: 33334, is_explicit_override: false },
      ],
    };

    const balances = computeMemberBalances([a, b, c], [exp], [
      {
        id: 'p1',
        trip_id: 'trip-1',
        from_member_id: 'b',
        to_member_id: 'a',
        amount_minor: 33333,
        is_marked_paid: true,
        paid_at: '2026-12-02T10:00:00Z',
      },
      {
        id: 'p2',
        trip_id: 'trip-1',
        from_member_id: 'c',
        to_member_id: 'a',
        amount_minor: 33334,
        is_marked_paid: false,
        paid_at: null,
      },
    ]);

    expect(balances.find((x) => x.member_id === 'b')?.net_balance_minor).toBe(0);
    expect(balances.find((x) => x.member_id === 'b')?.settled_paid_minor).toBe(33333);
    expect(balances.find((x) => x.member_id === 'c')?.net_balance_minor).toBe(-33334);
    expect(balances.find((x) => x.member_id === 'a')?.net_balance_minor).toBe(33334);
    expect(balances.find((x) => x.member_id === 'a')?.settled_received_minor).toBe(33333);
  });

  it('computes remaining settlement transfers in sync with paid settlements and new expenses', () => {
    const exp1: Expense = {
      id: 'e-1',
      trip_id: 'trip-1',
      title: 'Cab',
      amount_minor: 100000,
      category: 'transport',
      expense_at: '2026-12-01T12:00:00Z',
      paid_by_member_id: 'a',
      split_type: 'equal',
      is_fixed_upfront: false,
      admin_override_eligibility: false,
      notes: '',
      created_by_member_id: 'a',
      version: 1,
      created_at: '2026-12-01T12:00:00Z',
      updated_at: '2026-12-01T12:00:00Z',
      splits: [
        { id: 's1', expense_id: 'e-1', member_id: 'a', share_minor: 33333, is_explicit_override: false },
        { id: 's2', expense_id: 'e-1', member_id: 'b', share_minor: 33333, is_explicit_override: false },
        { id: 's3', expense_id: 'e-1', member_id: 'c', share_minor: 33334, is_explicit_override: false },
      ],
    };

    const exp2: Expense = {
      id: 'e-2',
      trip_id: 'trip-1',
      title: 'Hotel',
      amount_minor: 500000,
      category: 'stay',
      expense_at: '2026-12-01T14:00:00Z',
      paid_by_member_id: 'b',
      split_type: 'equal',
      is_fixed_upfront: false,
      admin_override_eligibility: false,
      notes: '',
      created_by_member_id: 'b',
      version: 1,
      created_at: '2026-12-01T14:00:00Z',
      updated_at: '2026-12-01T14:00:00Z',
      splits: [
        { id: 's4', expense_id: 'e-2', member_id: 'a', share_minor: 250000, is_explicit_override: false },
        { id: 's5', expense_id: 'e-2', member_id: 'b', share_minor: 250000, is_explicit_override: false },
      ],
    };

    const analytics = computeTripAnalytics([a, b, c], [exp1, exp2], [
      {
        id: 'p1',
        trip_id: 'trip-1',
        from_member_id: 'b',
        to_member_id: 'a',
        amount_minor: 33333,
        is_marked_paid: true,
        paid_at: '2026-12-01T13:00:00Z',
      },
      {
        id: 'p2',
        trip_id: 'trip-1',
        from_member_id: 'c',
        to_member_id: 'a',
        amount_minor: 33334,
        is_marked_paid: true,
        paid_at: '2026-12-01T13:05:00Z',
      },
    ]);

    expect(analytics.balances.find((x) => x.member_id === 'c')?.net_balance_minor).toBe(0);
    expect(analytics.transfers).toEqual([
      {
        from_member_id: 'a',
        from_name: 'Alice',
        to_member_id: 'b',
        to_name: 'Bob',
        amount_minor: 250000,
      },
    ]);
  });
});
