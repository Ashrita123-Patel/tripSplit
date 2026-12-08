'use client';

import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Lock, ShieldAlert, X } from 'lucide-react';
import type {
  CurrencyCode,
  Expense,
  ExpenseCategory,
  SplitType,
  TripMember,
} from '@/types/trip';
import {
  formatMinorCurrency,
  fromMinorUnits,
  getCurrencyInfo,
  toMinorUnits,
} from '@/lib/finance/currency';
import { getAutoSplitMemberIds, isMemberEligibleForExpense } from '@/lib/finance/eligibility';

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function getInitialExpenseDateTime(defaultDate: string, editingIso?: string): string {
  if (editingIso) {
    const parsed = new Date(editingIso);
    return Number.isNaN(parsed.getTime()) ? editingIso.slice(0, 16) : toLocalDateTimeInput(parsed);
  }
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const todayLocal = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  if (todayLocal === defaultDate) {
    return toLocalDateTimeInput(now);
  }
  return `${defaultDate}T18:00`;
}
import { computeEqualSplits } from '@/lib/finance/splits';
import { CATEGORY_META, CategoryIcon } from '@/components/ui/TravelModeBadge';

const CATEGORIES: ExpenseCategory[] = [
  'stay',
  'food',
  'transport',
  'activities',
  'shopping',
  'other',
];

interface ExpenseModalProps {
  tripId: string;
  currency: CurrencyCode;
  members: TripMember[];
  currentMember: TripMember | null;
  editingExpense: Expense | null;
  defaultDate: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onError: (msg: string) => void;
}

export default function ExpenseModal({
  tripId,
  currency,
  members,
  currentMember,
  editingExpense,
  defaultDate,
  onClose,
  onSaved,
  onError,
}: ExpenseModalProps) {
  const isAdmin = currentMember?.role === 'admin';
  const currencyInfo = getCurrencyInfo(currency);

  const [title, setTitle] = useState(editingExpense?.title ?? '');
  const [amountInput, setAmountInput] = useState(
    editingExpense ? String(fromMinorUnits(editingExpense.amount_minor, currency)) : ''
  );
  const [category, setCategory] = useState<ExpenseCategory>(editingExpense?.category ?? 'food');
  const [expenseDate, setExpenseDate] = useState(
    () => getInitialExpenseDateTime(defaultDate, editingExpense?.expense_at)
  );
  const [paidById, setPaidById] = useState(
    editingExpense?.paid_by_member_id ?? currentMember?.id ?? members[0]?.id ?? ''
  );
  const [splitType, setSplitType] = useState<SplitType>(editingExpense?.split_type ?? 'equal');
  const [isFixedUpfront, setIsFixedUpfront] = useState(
    editingExpense?.is_fixed_upfront ?? false
  );
  const [notes, setNotes] = useState(editingExpense?.notes ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const expenseAtIso = useMemo(() => {
    const parsed = new Date(expenseDate);
    return Number.isNaN(parsed.getTime()) ? `${defaultDate}T12:00:00.000Z` : parsed.toISOString();
  }, [expenseDate, defaultDate]);

  // Compute eligibility map whenever expenseDate changes
  const eligibilityByMember = useMemo(() => {
    const map = new Map<string, ReturnType<typeof isMemberEligibleForExpense>>();
    for (const m of members) {
      map.set(m.id, isMemberEligibleForExpense(m, expenseAtIso));
    }
    return map;
  }, [members, expenseAtIso]);

  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    if (editingExpense) {
      return editingExpense.splits.map((s) => s.member_id);
    }
    return members
      .filter((m) => isMemberEligibleForExpense(m, expenseAtIso).eligible)
      .map((m) => m.id);
  });

  const [overrideIds, setOverrideIds] = useState<string[]>(() => {
    if (editingExpense) {
      return editingExpense.splits.filter((s) => s.is_explicit_override).map((s) => s.member_id);
    }
    return [];
  });

  const [exactInputs, setExactInputs] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    if (editingExpense) {
      for (const s of editingExpense.splits) {
        initial[s.member_id] = String(fromMinorUnits(s.share_minor, currency));
      }
    }
    return initial;
  });

  const handleExpenseDateChange = (nextDate: string) => {
    setExpenseDate(nextDate);
    if (!editingExpense) {
      const parsed = new Date(nextDate);
      const nextIso = Number.isNaN(parsed.getTime())
        ? `${defaultDate}T12:00:00.000Z`
        : parsed.toISOString();
      const autoEligible = members
        .filter((m) => isMemberEligibleForExpense(m, nextIso).eligible)
        .map((m) => m.id);
      setSelectedIds(autoEligible);
      setOverrideIds([]);
    }
  };

  const parsedAmountMinor = useMemo(() => {
    const n = Number(amountInput);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return toMinorUnits(n, currency);
  }, [amountInput, currency]);

  const autoSplitIds = useMemo(
    () => getAutoSplitMemberIds(members, expenseAtIso, paidById),
    [members, expenseAtIso, paidById]
  );

  const effectiveParticipantIds = useMemo(() => {
    if (splitType === 'equal' && selectedIds.length === 0) {
      return autoSplitIds;
    }
    return selectedIds;
  }, [splitType, selectedIds, autoSplitIds]);

  const usingAutoSplitFallback = splitType === 'equal' && selectedIds.length === 0;

  const equalPreviewMap = useMemo(() => {
    const map = new Map<string, number>();
    if (splitType !== 'equal' || parsedAmountMinor <= 0 || effectiveParticipantIds.length === 0) {
      return map;
    }
    try {
      const splits = computeEqualSplits(parsedAmountMinor, effectiveParticipantIds, {
        paidByMemberId: paidById,
      });
      for (const sp of splits) {
        map.set(sp.member_id, sp.share_minor);
      }
    } catch {
      // ignore invalid intermediate state
    }
    return map;
  }, [splitType, parsedAmountMinor, effectiveParticipantIds, paidById]);

  const exactSumMinor = useMemo(() => {
    let total = 0;
    for (const id of selectedIds) {
      const val = Number(exactInputs[id] || 0);
      if (Number.isFinite(val) && val >= 0) {
        total += toMinorUnits(val, currency);
      }
    }
    return total;
  }, [selectedIds, exactInputs, currency]);

  const toggleParticipant = (member: TripMember) => {
    const elig = eligibilityByMember.get(member.id);
    const isCurrentlySelected = selectedIds.includes(member.id);

    if (!elig?.eligible && !isAdmin) {
      return; // Only Admin can override late-joiner/early-leaver rule
    }

    if (isCurrentlySelected) {
      setSelectedIds((prev) => prev.filter((id) => id !== member.id));
      setOverrideIds((prev) => prev.filter((id) => id !== member.id));
    } else {
      setSelectedIds((prev) => [...prev, member.id]);
      if (!elig?.eligible && isAdmin) {
        setOverrideIds((prev) => Array.from(new Set([...prev, member.id])));
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!title.trim()) {
      setFormError('Please enter an expense title.');
      return;
    }
    if (parsedAmountMinor <= 0) {
      setFormError('Amount must be greater than zero.');
      return;
    }
    if (!paidById) {
      setFormError('Please select who paid.');
      return;
    }
    if (splitType === 'exact' && selectedIds.length === 0) {
      setFormError('Select at least one person for exact split amounts.');
      return;
    }

    if (splitType === 'exact' && exactSumMinor !== parsedAmountMinor) {
      const diff = parsedAmountMinor - exactSumMinor;
      setFormError(
        `Exact split amounts must sum to ${formatMinorCurrency(parsedAmountMinor, currency)}. Difference: ${formatMinorCurrency(diff, currency, { showSign: true })}`
      );
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        ...(editingExpense
          ? { expense_id: editingExpense.id, expected_version: editingExpense.version }
          : {}),
        title: title.trim(),
        amount_minor: parsedAmountMinor,
        category,
        expense_at: expenseAtIso,
        paid_by_member_id: paidById,
        split_type: splitType,
        is_fixed_upfront: isFixedUpfront,
        admin_override_eligibility: overrideIds.length > 0,
        override_member_ids: overrideIds,
        participant_ids: splitType === 'equal' ? effectiveParticipantIds : undefined,
        exact_shares:
          splitType === 'exact'
            ? selectedIds.map((id) => ({
                member_id: id,
                share_minor: toMinorUnits(Number(exactInputs[id] || 0), currency),
                is_explicit_override: overrideIds.includes(id),
              }))
            : undefined,
        notes: notes.trim(),
        actor_member_id: currentMember?.id ?? null,
      };

      const res = await fetch(`/api/trips/${tripId}/expenses`, {
        method: editingExpense ? 'PATCH' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(currentMember?.id ? { 'x-member-id': currentMember.id } : {}),
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save expense');
      }

      await onSaved();
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save expense';
      setFormError(msg);
      onError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#161E46]/45 p-0 sm:items-center sm:p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-[#E6EFF3] bg-white p-5 sm:p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E6EFF3] pb-3">
          <div>
            <h3 className="text-lg font-extrabold text-[#161E46]">
              {editingExpense ? 'Edit Expense' : 'Add Shared Expense'}
            </h3>
            <p className="text-xs text-[#6D7593]">
              Late joiners & early leavers are filtered automatically by expense date.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[#6D7593] hover:bg-[#F2F9FB] hover:text-[#161E46]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {formError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* Title + Amount */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Title *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Jaipur Dinner, Hotel Booking"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Amount ({currencyInfo.symbol}) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="0.00"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>
          </div>

          {/* Category Pills */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Category
            </label>
            <div className="mt-1.5 grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {CATEGORIES.map((cat) => {
                const meta = CATEGORY_META[cat];
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`flex items-center justify-center gap-1 rounded-xl border px-2 py-2 text-xs font-bold transition ${
                      active
                        ? 'border-[#1B9C99] bg-[#DFF4F2] text-[#15827F]'
                        : 'border-[#E6EFF3] bg-white text-[#6D7593] hover:bg-[#F5FAFC]'
                    }`}
                  >
                    <CategoryIcon category={cat} className="h-3.5 w-3.5" />
                    <span>{meta.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Date + Paid By */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Expense Date & Time
              </label>
              <input
                type="datetime-local"
                value={expenseDate}
                onChange={(e) => handleExpenseDateChange(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Paid By (One Person)
              </label>
              <select
                value={paidById}
                onChange={(e) => setPaidById(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.display_name} {m.status === 'left' ? '(Left)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Fixed/upfront toggle */}
          <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={isFixedUpfront}
              onChange={(e) => setIsFixedUpfront(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>
              <strong>Fixed / Upfront Cost</strong> (pre-booked hotel, cab, rental, or tickets known in advance)
            </span>
          </label>

          {/* Split Type Toggle */}
          <div>
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Split Method
              </label>
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setSplitType('equal')}
                  className={`rounded-lg px-3 py-1 transition ${
                    splitType === 'equal'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Equal Split
                </button>
                <button
                  type="button"
                  onClick={() => setSplitType('exact')}
                  className={`rounded-lg px-3 py-1 transition ${
                    splitType === 'exact'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Exact Amounts
                </button>
              </div>
            </div>

            {/* Participants list with eligibility & split preview */}
            <div className="mt-2 space-y-2 rounded-2xl border border-[#E6EFF3] p-3">
              {usingAutoSplitFallback && (
                <div className="rounded-xl border border-[#B4E5E2] bg-[#EFFAF9] px-3 py-2 text-xs font-medium text-[#15827F]">
                  No members manually selected — splitting equally among all eligible members automatically. Check or uncheck below only if you want to include a late joiner or exclude someone.
                </div>
              )}
              {members.map((member) => {
                const elig = eligibilityByMember.get(member.id);
                const isSelected = selectedIds.includes(member.id);
                const isAutoIncluded = usingAutoSplitFallback && autoSplitIds.includes(member.id);
                const isOverridden = overrideIds.includes(member.id);
                const equalShare = equalPreviewMap.get(member.id);
                const blockedForMember = !elig?.eligible && !isAdmin;

                return (
                  <div
                    key={member.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm transition ${
                      isSelected || isAutoIncluded
                        ? 'border-[#B4E5E2] bg-[#EFFAF9]/70'
                        : 'border-[#E6EFF3] bg-[#F8FCFD] opacity-75'
                    }`}
                  >
                    <label
                      className={`flex items-center gap-2.5 ${
                        blockedForMember ? 'cursor-not-allowed' : 'cursor-pointer'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        disabled={blockedForMember}
                        onChange={() => toggleParticipant(member)}
                        className="h-4 w-4 rounded border-[#B9CED8] accent-[#1B9C99] disabled:opacity-50"
                      />
                      <span
                        className="inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold text-white"
                        style={{ backgroundColor: member.avatar_color }}
                      >
                        {member.display_name.charAt(0).toUpperCase()}
                      </span>
                      <div>
                        <span className="font-bold text-[#161E46]">
                          {member.display_name}
                        </span>
                        {member.id === paidById && (
                          <span className="ml-1.5 rounded-full bg-[#DFF4F2] px-2 py-0.5 text-[10px] font-bold text-[#15827F]">
                            PAYER
                          </span>
                        )}
                        {!elig?.eligible && (
                          <span className="ml-1.5 inline-flex items-center gap-1 rounded-full bg-[#FEF5CC] px-2 py-0.5 text-[10px] font-bold text-[#8E6A06]">
                            {elig?.reason === 'not_joined_yet'
                              ? `Joined ${member.joined_at.slice(0, 10)}`
                              : `Left ${member.left_at?.slice(0, 10)}`}
                          </span>
                        )}
                        {isOverridden && (
                          <span className="ml-1.5 inline-flex items-center gap-0.5 rounded-full bg-[#D2F0F7] px-2 py-0.5 text-[10px] font-bold text-[#161E46]">
                            <ShieldAlert className="h-3 w-3 text-[#1B9C99]" />
                            Admin Override
                          </span>
                        )}
                      </div>
                    </label>

                    <div className="ml-auto flex items-center gap-2">
                      {!elig?.eligible && !isAdmin && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#6D7593]">
                          <Lock className="h-3 w-3" /> Admin only
                        </span>
                      )}

                      {splitType === 'equal' && (isSelected || isAutoIncluded) && equalShare !== undefined && (
                        <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-[#161E46] tabular-nums">
                          {isAutoIncluded && (
                            <span className="rounded-full bg-[#D2F0F7] px-2 py-0.5 font-sans text-[10px] font-bold text-[#161E46]">
                              Auto
                            </span>
                          )}
                          {formatMinorCurrency(equalShare, currency)}
                        </span>
                      )}

                      {splitType === 'exact' && isSelected && (
                        <div className="flex items-center gap-1">
                          <span className="text-xs text-slate-500">{currencyInfo.symbol}</span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={exactInputs[member.id] ?? ''}
                            onChange={(e) =>
                              setExactInputs((prev) => ({
                                ...prev,
                                [member.id]: e.target.value,
                              }))
                            }
                            placeholder="0.00"
                            className="w-24 rounded-lg border border-slate-300 bg-white px-2 py-1 text-right font-mono text-xs tabular-nums focus:border-indigo-500 focus:outline-none"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {splitType === 'exact' && parsedAmountMinor > 0 && (
                <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-xs">
                  <span className="font-medium text-slate-600">
                    Exact Split Sum: {formatMinorCurrency(exactSumMinor, currency)} /{' '}
                    {formatMinorCurrency(parsedAmountMinor, currency)}
                  </span>
                  {exactSumMinor === parsedAmountMinor ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Matches exactly
                    </span>
                  ) : (
                    <span className="font-semibold text-rose-600 tabular-nums">
                      Remaining:{' '}
                      {formatMinorCurrency(parsedAmountMinor - exactSumMinor, currency, {
                        showSign: true,
                      })}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Notes (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Receipt ref or details…"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-[#D9E7ED] px-4 py-2 text-sm font-semibold text-[#6D7593] hover:bg-[#F5FAFC]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-full bg-[#1B9C99] px-5 py-2 text-sm font-bold text-white shadow-xs hover:bg-[#15827F] disabled:opacity-50"
            >
              {submitting ? 'Saving…' : editingExpense ? 'Update Expense' : 'Save Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
