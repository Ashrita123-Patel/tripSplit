import type { Expense, ExpenseCategory, SettlementPayment, TripMember } from '@/types/trip';

export interface MemberBalance {
  member_id: string;
  display_name: string;
  avatar_color: string;
  role: TripMember['role'];
  status: TripMember['status'];
  total_paid_minor: number;
  total_consumed_minor: number;
  settled_paid_minor: number;
  settled_received_minor: number;
  net_balance_minor: number; // + = is owed, - = owes
}

export interface SettlementTransfer {
  from_member_id: string;
  from_name: string;
  to_member_id: string;
  to_name: string;
  amount_minor: number;
}

export interface CategoryBreakdownItem {
  category: ExpenseCategory;
  total_minor: number;
  count: number;
  percentage: number;
}

export interface DaySpendItem {
  date: string; // YYYY-MM-DD
  total_minor: number;
  count: number;
}

export interface TripAnalytics {
  total_spend_minor: number;
  expense_count: number;
  average_per_member_minor: number;
  fixed_upfront_minor: number;
  balances: MemberBalance[];
  transfers: SettlementTransfer[];
  category_breakdown: CategoryBreakdownItem[];
  day_wise_trend: DaySpendItem[];
}

const CATEGORIES: ExpenseCategory[] = [
  'stay',
  'food',
  'transport',
  'activities',
  'shopping',
  'other',
];

/**
 * Computes running per-member paid, consumed, and net balances.
 * Note: If a member pays and is also in `expense.splits`, their own share
 * adds to both `total_paid_minor` and `total_consumed_minor`, so their net effect
 * is `(amount_minor - own_share_minor)` — their own share is never owed to themselves.
 */
export function computeMemberBalances(
  members: TripMember[],
  expenses: Expense[],
  settlementPayments: SettlementPayment[] = []
): MemberBalance[] {
  const paidMap = new Map<string, number>();
  const consumedMap = new Map<string, number>();
  const settledPaidMap = new Map<string, number>();
  const settledReceivedMap = new Map<string, number>();

  for (const m of members) {
    paidMap.set(m.id, 0);
    consumedMap.set(m.id, 0);
    settledPaidMap.set(m.id, 0);
    settledReceivedMap.set(m.id, 0);
  }

  for (const exp of expenses) {
    paidMap.set(exp.paid_by_member_id, (paidMap.get(exp.paid_by_member_id) ?? 0) + exp.amount_minor);
    for (const split of exp.splits) {
      consumedMap.set(split.member_id, (consumedMap.get(split.member_id) ?? 0) + split.share_minor);
    }
  }

  if (expenses.length > 0) {
    for (const payment of settlementPayments) {
      if (!payment.is_marked_paid) continue;
      settledPaidMap.set(
        payment.from_member_id,
        (settledPaidMap.get(payment.from_member_id) ?? 0) + payment.amount_minor
      );
      settledReceivedMap.set(
        payment.to_member_id,
        (settledReceivedMap.get(payment.to_member_id) ?? 0) + payment.amount_minor
      );
    }
  }

  return members.map((m) => {
    const paid = paidMap.get(m.id) ?? 0;
    const consumed = consumedMap.get(m.id) ?? 0;
    const settledPaid = settledPaidMap.get(m.id) ?? 0;
    const settledReceived = settledReceivedMap.get(m.id) ?? 0;
    return {
      member_id: m.id,
      display_name: m.display_name,
      avatar_color: m.avatar_color,
      role: m.role,
      status: m.status,
      total_paid_minor: paid,
      total_consumed_minor: consumed,
      settled_paid_minor: settledPaid,
      settled_received_minor: settledReceived,
      net_balance_minor: paid - consumed + settledPaid - settledReceived,
    };
  });
}

/**
 * Simplifies all debts (including circular debts A -> B -> C -> A) into a minimum
 * set of settlement transfers using greedy creditor/debtor matching on integer minor units.
 */
export function simplifyDebts(balances: MemberBalance[]): SettlementTransfer[] {
  const creditors = balances
    .filter((b) => b.net_balance_minor > 0)
    .map((b) => ({
      member_id: b.member_id,
      name: b.display_name,
      remaining: b.net_balance_minor,
    }));

  const debtors = balances
    .filter((b) => b.net_balance_minor < 0)
    .map((b) => ({
      member_id: b.member_id,
      name: b.display_name,
      remaining: Math.abs(b.net_balance_minor),
    }));

  const transfers: SettlementTransfer[] = [];

  // Sort descending by amount; deterministic tie-breaker by member_id
  const sortDesc = <T extends { remaining: number; member_id: string }>(arr: T[]) =>
    arr.sort((a, b) => b.remaining - a.remaining || a.member_id.localeCompare(b.member_id));

  sortDesc(creditors);
  sortDesc(debtors);

  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];

    if (debtor.remaining === 0) {
      i++;
      continue;
    }
    if (creditor.remaining === 0) {
      j++;
      continue;
    }

    const settleAmount = Math.min(debtor.remaining, creditor.remaining);
    if (settleAmount > 0) {
      transfers.push({
        from_member_id: debtor.member_id,
        from_name: debtor.name,
        to_member_id: creditor.member_id,
        to_name: creditor.name,
        amount_minor: settleAmount,
      });
    }

    debtor.remaining -= settleAmount;
    creditor.remaining -= settleAmount;

    if (debtor.remaining === 0) i++;
    if (creditor.remaining === 0) j++;

    // Re-sort remaining slices to keep greedy largest-first matching
    if (i < debtors.length && j < creditors.length) {
      sortDesc(debtors.slice(i));
      sortDesc(creditors.slice(j));
    }
  }

  return transfers;
}

/**
 * Computes full end-of-trip analytics and remaining settlement plan deterministically.
 */
export function computeTripAnalytics(
  members: TripMember[],
  expenses: Expense[],
  settlementPayments: SettlementPayment[] = []
): TripAnalytics {
  const balances = computeMemberBalances(members, expenses, settlementPayments);
  const transfers = simplifyDebts(balances);

  const totalSpend = expenses.reduce((sum, e) => sum + e.amount_minor, 0);
  const fixedUpfront = expenses
    .filter((e) => e.is_fixed_upfront)
    .reduce((sum, e) => sum + e.amount_minor, 0);

  const activeOrConsumingCount = Math.max(
    1,
    balances.filter((b) => b.total_consumed_minor > 0 || b.total_paid_minor > 0 || b.status === 'active').length
  );

  // Category breakdown
  const catTotals = new Map<ExpenseCategory, { total: number; count: number }>();
  for (const cat of CATEGORIES) {
    catTotals.set(cat, { total: 0, count: 0 });
  }
  for (const exp of expenses) {
    const entry = catTotals.get(exp.category) ?? { total: 0, count: 0 };
    entry.total += exp.amount_minor;
    entry.count += 1;
    catTotals.set(exp.category, entry);
  }

  const categoryBreakdown: CategoryBreakdownItem[] = CATEGORIES.map((cat) => {
    const entry = catTotals.get(cat)!;
    return {
      category: cat,
      total_minor: entry.total,
      count: entry.count,
      percentage: totalSpend > 0 ? Math.round((entry.total / totalSpend) * 1000) / 10 : 0,
    };
  }).filter((item) => item.total_minor > 0);

  // Day-wise trend
  const dayMap = new Map<string, { total: number; count: number }>();
  for (const exp of expenses) {
    const day = exp.expense_at.slice(0, 10);
    const entry = dayMap.get(day) ?? { total: 0, count: 0 };
    entry.total += exp.amount_minor;
    entry.count += 1;
    dayMap.set(day, entry);
  }

  const dayWiseTrend: DaySpendItem[] = Array.from(dayMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, data]) => ({
      date,
      total_minor: data.total,
      count: data.count,
    }));

  return {
    total_spend_minor: totalSpend,
    expense_count: expenses.length,
    average_per_member_minor: Math.round(totalSpend / activeOrConsumingCount),
    fixed_upfront_minor: fixedUpfront,
    balances,
    transfers,
    category_breakdown: categoryBreakdown,
    day_wise_trend: dayWiseTrend,
  };
}
