'use client';

import { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  Download,
  Lock,
  Sparkles,
  Unlock,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  Expense,
  SettlementPayment,
  Trip,
  TripMember,
} from '@/types/trip';
import { formatMinorCurrency, fromMinorUnits } from '@/lib/finance/currency';
import { computeTripAnalytics } from '@/lib/finance/settlement';
import { CATEGORY_META } from '@/components/ui/TravelModeBadge';

interface SettlementDashboardProps {
  trip: Trip;
  members: TripMember[];
  expenses: Expense[];
  settlementPayments: SettlementPayment[];
  currentMember: TripMember | null;
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
}

export default function SettlementDashboard({
  trip,
  members,
  expenses,
  settlementPayments,
  currentMember,
  onRefresh,
  onError,
}: SettlementDashboardProps) {
  const isAdmin = currentMember?.role === 'admin';
  const currency = trip.base_currency;
  const analytics = useMemo(
    () => computeTripAnalytics(members, expenses, settlementPayments),
    [members, expenses, settlementPayments]
  );

  const [togglingTrip, setTogglingTrip] = useState(false);
  const [busyTransferKey, setBusyTransferKey] = useState<string | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const membersById = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );

  const paymentStatusMap = useMemo(() => {
    const map = new Map<string, SettlementPayment>();
    for (const p of settlementPayments) {
      map.set(`${p.from_member_id}__${p.to_member_id}`, p);
    }
    return map;
  }, [settlementPayments]);

  const recordedPaidPayments = useMemo(
    () =>
      expenses.length > 0
        ? settlementPayments.filter((p) => p.is_marked_paid && p.amount_minor > 0)
        : [],
    [expenses.length, settlementPayments]
  );

  const handleToggleTripStatus = async () => {
    setTogglingTrip(true);
    try {
      const nextStatus = trip.status === 'active' ? 'closed' : 'active';
      const res = await fetch(`/api/trips/${trip.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(currentMember?.id ? { 'x-member-id': currentMember.id } : {}),
        },
        body: JSON.stringify({
          status: nextStatus,
          expected_version: trip.version,
          actor_member_id: currentMember?.id ?? null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update trip status');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not change trip status');
    } finally {
      setTogglingTrip(false);
    }
  };

  const handleTogglePaid = async (
    fromId: string,
    toId: string,
    amountMinor: number,
    nextPaid: boolean
  ) => {
    const key = `${fromId}__${toId}`;
    setBusyTransferKey(key);
    try {
      const res = await fetch(`/api/trips/${trip.id}/settlements`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from_member_id: fromId,
          to_member_id: toId,
          amount_minor: amountMinor,
          is_marked_paid: nextPaid,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update settlement status');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not update payment status');
    } finally {
      setBusyTransferKey(null);
    }
  };

  const handleCopySummary = async () => {
    const lines = [
      `TripSplit Summary — ${trip.name} (${trip.origin} → ${trip.destination})`,
      `Total Spend: ${formatMinorCurrency(analytics.total_spend_minor, currency)}`,
      `Avg per Person: ${formatMinorCurrency(analytics.average_per_member_minor, currency)}`,
      '',
      'Settlement Plan (Minimized Transfers):',
      ...(analytics.transfers.length > 0
        ? analytics.transfers.map(
            (t) =>
              `• ${t.from_name} pays ${t.to_name}: ${formatMinorCurrency(t.amount_minor, currency)}`
          )
        : ['• Everyone is settled!']),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 1800);
    } catch {
      onError('Could not copy summary.');
    }
  };

  const handleDownloadCsv = () => {
    const membersById = new Map(members.map((m) => [m.id, m.display_name]));
    const rows = [
      ['Type', 'Title / From', 'Category / To', 'Date', 'Paid By', 'Amount', 'Currency'],
      ...expenses.map((e) => [
        'Expense',
        `"${e.title.replace(/"/g, '""')}"`,
        e.category,
        e.expense_at.slice(0, 10),
        `"${membersById.get(e.paid_by_member_id) ?? 'Unknown'}"`,
        String(fromMinorUnits(e.amount_minor, currency)),
        currency,
      ]),
      ...analytics.transfers.map((t) => [
        'Settlement',
        `"${t.from_name}"`,
        `"${t.to_name}"`,
        trip.end_date,
        `"${t.from_name}"`,
        String(fromMinorUnits(t.amount_minor, currency)),
        currency,
      ]),
    ];

    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${trip.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-settlement.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Chart data preparation
  const categoryChartData = analytics.category_breakdown.map((item) => ({
    name: CATEGORY_META[item.category].label,
    value: fromMinorUnits(item.total_minor, currency),
    color: CATEGORY_META[item.category].chartColor,
    percentage: item.percentage,
  }));

  const dayChartData = analytics.day_wise_trend.map((d) => ({
    date: d.date.slice(5),
    amount: fromMinorUnits(d.total_minor, currency),
  }));

  const paidVsConsumedData = analytics.balances.map((b) => ({
    name: b.display_name,
    Paid: fromMinorUnits(b.total_paid_minor, currency),
    Consumed: fromMinorUnits(b.total_consumed_minor, currency),
  }));

  return (
    <div className="space-y-6">
      {/* Close / Reopen Trip Header Banner */}
      <div
        className={`rounded-2xl border p-4 sm:p-5 ${
          trip.status === 'closed'
            ? 'border-[#B4E5E2] bg-[#EFFAF9]'
            : 'border-[#E6EFF3] bg-[#F8FCFD]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span
                className={`rounded-full px-3 py-0.5 text-[11px] font-bold uppercase ${
                  trip.status === 'closed'
                    ? 'bg-[#1B9C99] text-white'
                    : 'bg-[#D2F0F7] text-[#161E46]'
                }`}
              >
                {trip.status === 'closed' ? 'Trip Closed · Final Report' : 'Live Preview (Trip Active)'}
              </span>
            </div>
            <h2 className="mt-1.5 text-lg font-extrabold text-[#161E46]">
              End-of-Trip Analysis & Minimized Settlement
            </h2>
            <p className="text-xs text-[#6D7593]">
              {trip.status === 'closed'
                ? 'This trip is closed. Review final cost breakdowns and settle up with the minimum number of transfers.'
                : 'Preview live analytics anytime, or close the trip as Trip Admin to lock expenses and finalize settlement.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#D9E7ED] bg-white px-3.5 py-2 text-xs font-bold text-[#161E46] hover:bg-[#F2F9FB]"
            >
              <Copy className="h-3.5 w-3.5 text-[#1B9C99]" />
              {copiedSummary ? 'Copied Summary!' : 'Copy Summary'}
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1B9C99] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#15827F]"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            {isAdmin && (
              <button
                type="button"
                disabled={togglingTrip}
                onClick={handleToggleTripStatus}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold shadow-xs transition ${
                  trip.status === 'active'
                    ? 'bg-[#FBE067] text-[#161E46] hover:bg-[#F5D342]'
                    : 'bg-[#161E46] text-white hover:bg-[#232D61]'
                }`}
              >
                {trip.status === 'active' ? (
                  <>
                    <Lock className="h-3.5 w-3.5" /> Close Trip & Finalize
                  </>
                ) : (
                  <>
                    <Unlock className="h-3.5 w-3.5" /> Reopen Trip
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E6EFF3] bg-white p-4 shadow-[0_6px_20px_rgba(22,30,70,0.03)]">
          <p className="text-[11px] font-bold uppercase tracking-wide text-[#6D7593]">
            Total Trip Cost
          </p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#161E46] tabular-nums">
            {formatMinorCurrency(analytics.total_spend_minor, currency)}
          </p>
          <p className="mt-1 text-xs text-[#6D7593]">{analytics.expense_count} expenses logged</p>
        </div>

        <div className="rounded-2xl border border-[#E6EFF3] bg-white p-4 shadow-[0_6px_20px_rgba(22,30,70,0.03)]">
          <p className="text-[11px] font-bold uppercase tracking-wide text-[#6D7593]">
            Avg Per-Person Spend
          </p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#1B9C99] tabular-nums">
            {formatMinorCurrency(analytics.average_per_member_minor, currency)}
          </p>
          <p className="mt-1 text-xs text-[#6D7593]">Across {members.length} trip members</p>
        </div>

        <div className="rounded-2xl border border-[#E6EFF3] bg-white p-4 shadow-[0_6px_20px_rgba(22,30,70,0.03)]">
          <p className="text-[11px] font-bold uppercase tracking-wide text-[#6D7593]">
            Fixed / Upfront Bookings
          </p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#161E46] tabular-nums">
            {formatMinorCurrency(analytics.fixed_upfront_minor, currency)}
          </p>
          <p className="mt-1 text-xs text-[#6D7593]">Hotels, tickets & pre-booked cabs</p>
        </div>

        <div className="rounded-2xl border border-[#E6EFF3] bg-white p-4 shadow-[0_6px_20px_rgba(22,30,70,0.03)]">
          <p className="text-[11px] font-bold uppercase tracking-wide text-[#6D7593]">
            Minimized Transfers
          </p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#1B9C99] tabular-nums">
            {analytics.transfers.length}
          </p>
          <p className="mt-1 text-xs text-[#6D7593]">
            {recordedPaidPayments.length > 0
              ? `${recordedPaidPayments.length} settlement${recordedPaidPayments.length === 1 ? '' : 's'} already paid`
              : 'Circular debts simplified'}
          </p>
        </div>
      </div>

      {/* Minimized Settlement Plan */}
      <div className="rounded-2xl border border-[#E6EFF3] bg-white p-5 shadow-[0_6px_20px_rgba(22,30,70,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6EFF3] pb-3">
          <div>
            <h3 className="text-base font-extrabold text-[#161E46]">
              Minimized Settlement Plan
            </h3>
            <p className="text-xs text-[#6D7593]">
              Deterministic debt-simplification removes circular debts (A→B→C→A) into the fewest possible payments.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-[#D2F0F7] px-3 py-1 text-xs font-bold text-[#161E46]">
            <Sparkles className="h-3.5 w-3.5 text-[#1B9C99]" /> Exact Integer Math
          </span>
        </div>

        {analytics.transfers.length === 0 ? (
          <div className="py-8 text-center">
            <CheckCircle2 className="mx-auto h-9 w-9 text-[#1B9C99]" />
            <p className="mt-2 text-sm font-bold text-[#161E46]">
              All balances are completely settled!
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-2.5">
            {analytics.transfers.map((t) => {
              const key = `${t.from_member_id}__${t.to_member_id}`;
              const existingPayment = paymentStatusMap.get(key);
              const existingPaidMinor =
                existingPayment?.is_marked_paid ? existingPayment.amount_minor : 0;

              return (
                <div
                  key={key}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E6EFF3] bg-[#F8FCFD] p-3.5 transition"
                >
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-bold text-[#B92D53]">{t.from_name}</span>
                    <span className="text-xs text-[#6D7593]">pays</span>
                    <ArrowRight className="h-4 w-4 text-[#8FA1B3]" />
                    <span className="font-bold text-[#15827F]">{t.to_name}</span>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="font-mono text-base font-extrabold text-[#161E46] tabular-nums">
                      {formatMinorCurrency(t.amount_minor, currency)}
                    </span>
                    <button
                      type="button"
                      disabled={busyTransferKey === key}
                      onClick={() =>
                        handleTogglePaid(
                          t.from_member_id,
                          t.to_member_id,
                          existingPaidMinor + t.amount_minor,
                          true
                        )
                      }
                      className="rounded-full bg-[#FBE067] px-3.5 py-1.5 text-xs font-extrabold text-[#161E46] transition hover:bg-[#F5D342]"
                    >
                      Mark Paid
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {recordedPaidPayments.length > 0 && (
          <div className="mt-5 border-t border-[#E6EFF3] pt-4">
            <h4 className="text-xs font-bold uppercase tracking-wide text-[#6D7593]">
              Recorded Settlement Payments
            </h4>
            <div className="mt-2.5 space-y-2">
              {recordedPaidPayments.map((p) => {
                const key = `${p.from_member_id}__${p.to_member_id}`;
                const fromName = membersById.get(p.from_member_id)?.display_name ?? 'Member';
                const toName = membersById.get(p.to_member_id)?.display_name ?? 'Member';
                return (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#B4E5E2] bg-[#EFFAF9] p-3 transition"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-bold text-[#15827F]">{fromName}</span>
                      <span className="text-xs font-semibold text-[#1B9C99]">paid</span>
                      <ArrowRight className="h-4 w-4 text-[#1B9C99]" />
                      <span className="font-bold text-[#15827F]">{toName}</span>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="font-mono text-base font-extrabold text-[#161E46] tabular-nums">
                        {formatMinorCurrency(p.amount_minor, currency)}
                      </span>
                      <button
                        type="button"
                        disabled={busyTransferKey === key}
                        onClick={() =>
                          handleTogglePaid(
                            p.from_member_id,
                            p.to_member_id,
                            p.amount_minor,
                            false
                          )
                        }
                        className="rounded-full bg-[#1B9C99] px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-[#15827F]"
                        title="Click to undo paid mark"
                      >
                        Paid ✓
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Charts Grid */}
      {expenses.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Category Breakdown */}
          <div className="rounded-2xl border border-[#E6EFF3] bg-white p-5 shadow-[0_6px_20px_rgba(22,30,70,0.03)]">
            <h3 className="text-base font-extrabold text-[#161E46]">Category-Wise Breakdown</h3>
            <div className="mt-3 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={categoryChartData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={88}
                    paddingAngle={3}
                  >
                    {categoryChartData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val: unknown) =>
                      `${formatMinorCurrency(Math.round(Number(val) * 100), currency)}`
                    }
                  />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Day-wise Spending Trend (Inspired by reference ice-blue bars + yellow highlight) */}
          <div className="rounded-2xl border border-[#E6EFF3] bg-white p-5 shadow-[0_6px_20px_rgba(22,30,70,0.03)]">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#161E46]">Day-Wise Spending Trend</h3>
              <div className="flex items-center gap-3 text-[11px] font-semibold text-[#6D7593]">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#FBE067]" /> Peak Day
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#D2F0F7]" /> Other Days
                </span>
              </div>
            </div>
            <div className="mt-3 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dayChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EEF5F8" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#6D7593' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: '#6D7593' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(val: unknown) =>
                      `${formatMinorCurrency(Math.round(Number(val) * 100), currency)}`
                    }
                  />
                  <Bar dataKey="amount" name="Spend" radius={[8, 8, 8, 8]} maxBarSize={36}>
                    {dayChartData.map((entry, idx) => {
                      const maxVal = Math.max(...dayChartData.map((d) => d.amount));
                      return (
                        <Cell
                          key={`${entry.date}-${idx}`}
                          fill={entry.amount === maxVal ? '#FBE067' : '#D2F0F7'}
                        />
                      );
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Paid vs Consumed per Person */}
          <div className="rounded-2xl border border-[#E6EFF3] bg-white p-5 shadow-[0_6px_20px_rgba(22,30,70,0.03)] lg:col-span-2">
            <h3 className="text-base font-extrabold text-[#161E46]">
              Who Paid vs. Actually Consumed
            </h3>
            <p className="text-xs text-[#6D7593]">
              Compares each member’s out-of-pocket payments against their actual share of expenses.
            </p>
            <div className="mt-3 h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={paidVsConsumedData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EEF5F8" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#6D7593' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: '#6D7593' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(val: unknown) =>
                      `${formatMinorCurrency(Math.round(Number(val) * 100), currency)}`
                    }
                  />
                  <Legend />
                  <Bar dataKey="Paid" fill="#1B9C99" radius={[8, 8, 0, 0]} maxBarSize={42} />
                  <Bar dataKey="Consumed" fill="#FBE067" radius={[8, 8, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
