'use client';

import { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Pencil,
  Pin,
  Plus,
  Receipt,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import type { CurrencyCode, Expense, ExpenseCategory, TripMember } from '@/types/trip';
import { formatMinorCurrency } from '@/lib/finance/currency';
import { CATEGORY_META, CategoryIcon } from '@/components/ui/TravelModeBadge';
import ExpenseModal from './ExpenseModal';

interface ExpensesPanelProps {
  tripId: string;
  currency: CurrencyCode;
  defaultDate: string;
  expenses: Expense[];
  members: TripMember[];
  currentMember: TripMember | null;
  isClosed: boolean;
  allSettled?: boolean;
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
}

export default function ExpensesPanel({
  tripId,
  currency,
  defaultDate,
  expenses,
  members,
  currentMember,
  isClosed,
  allSettled = false,
  onRefresh,
  onError,
}: ExpensesPanelProps) {
  const [filterCategory, setFilterCategory] = useState<ExpenseCategory | 'all'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const membersById = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );

  const filteredExpenses = useMemo(() => {
    if (filterCategory === 'all') return expenses;
    return expenses.filter((e) => e.category === filterCategory);
  }, [expenses, filterCategory]);

  const totalMinor = useMemo(
    () => filteredExpenses.reduce((sum, e) => sum + e.amount_minor, 0),
    [filteredExpenses]
  );

  const handleDelete = async (expense: Expense) => {
    setDeletingId(expense.id);
    try {
      const res = await fetch(`/api/trips/${tripId}/expenses?expense_id=${expense.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete expense');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not delete expense');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-extrabold text-[#161E46]">Shared & Fixed Expenses</h2>
            {expenses.length > 0 && allSettled && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#DFF4F2] px-2.5 py-0.5 text-xs font-bold text-[#15827F]">
                <CheckCircle2 className="h-3.5 w-3.5" /> All Settled
              </span>
            )}
          </div>
          <p className="text-sm text-[#6D7593]">
            Showing {filteredExpenses.length} expense{filteredExpenses.length === 1 ? '' : 's'} totaling{' '}
            <strong className="font-mono text-[#161E46] tabular-nums">
              {formatMinorCurrency(totalMinor, currency)}
            </strong>
          </p>
        </div>

        {!isClosed && (
          <button
            type="button"
            onClick={() => {
              setEditingExpense(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#1B9C99] px-4 py-2 text-sm font-bold text-white shadow-xs transition hover:bg-[#15827F]"
          >
            <Plus className="h-4 w-4" />
            Add Expense
          </button>
        )}
      </div>

      {/* Category Filters */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setFilterCategory('all')}
          className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
            filterCategory === 'all'
              ? 'bg-[#161E46] text-white'
              : 'bg-[#F5FAFC] text-[#6D7593] border border-[#E6EFF3] hover:bg-[#D2F0F7] hover:text-[#161E46]'
          }`}
        >
          All ({expenses.length})
        </button>
        {(Object.keys(CATEGORY_META) as ExpenseCategory[]).map((cat) => {
          const count = expenses.filter((e) => e.category === cat).length;
          if (count === 0) return null;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setFilterCategory(cat)}
              className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                filterCategory === cat
                  ? 'bg-[#1B9C99] text-white'
                  : 'bg-[#F5FAFC] text-[#6D7593] border border-[#E6EFF3] hover:bg-[#D2F0F7] hover:text-[#161E46]'
              }`}
            >
              <CategoryIcon category={cat} className="h-3.5 w-3.5" />
              {CATEGORY_META[cat].label} ({count})
            </button>
          );
        })}
      </div>

      {filteredExpenses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#CBE4EC] bg-[#F8FCFD] p-10 text-center">
          <Receipt className="mx-auto h-9 w-9 text-[#89BECA]" />
          <p className="mt-2 text-sm font-bold text-[#161E46]">No expenses logged yet</p>
          <p className="mt-1 text-xs text-[#6D7593]">
            Add hotel bookings, meals, cab fares, or tickets. Splits adjust automatically for late joiners.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredExpenses.map((exp) => {
            const payer = membersById.get(exp.paid_by_member_id);
            const catMeta = CATEGORY_META[exp.category];
            return (
              <div
                key={exp.id}
                className="rounded-2xl border border-[#E6EFF3] bg-white p-4 shadow-[0_4px_16px_rgba(22,30,70,0.03)] transition hover:border-[#B4E5E2]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${catMeta.colorClass}`}
                      >
                        <CategoryIcon category={exp.category} className="h-3.5 w-3.5" />
                        {catMeta.label}
                      </span>
                      <h3 className="text-base font-extrabold text-[#161E46]">{exp.title}</h3>
                      {exp.is_fixed_upfront && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#D2F0F7] px-2.5 py-0.5 text-[11px] font-bold text-[#161E46]">
                          <Pin className="h-3 w-3 text-[#1B9C99]" /> Fixed Upfront
                        </span>
                      )}
                      {exp.admin_override_eligibility && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF5CC] px-2.5 py-0.5 text-[11px] font-bold text-[#8E6A06]">
                          <ShieldAlert className="h-3 w-3" /> Admin Override
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6D7593]">
                      <span>
                        Paid by{' '}
                        <strong className="text-[#161E46]">
                          {payer?.display_name ?? 'Unknown'}
                        </strong>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5 text-[#1B9C99]" />
                        {new Date(exp.expense_at).toLocaleDateString('en-IN', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </span>
                      <span className="uppercase font-bold text-[#8FA1B3]">
                        {exp.split_type} split ({exp.splits.length})
                      </span>
                    </div>

                    {exp.notes && <p className="text-xs text-[#6D7593]">{exp.notes}</p>}

                    {/* Split breakdown chips */}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {exp.splits.map((sp) => {
                        const m = membersById.get(sp.member_id);
                        return (
                          <span
                            key={sp.id}
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#F5FAFC] border border-[#E6EFF3] px-2.5 py-0.5 text-[11px] font-semibold text-[#161E46] tabular-nums"
                          >
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: m?.avatar_color ?? '#1B9C99' }}
                            />
                            {m?.display_name ?? 'Member'}:{' '}
                            <strong className="font-mono">
                              {formatMinorCurrency(sp.share_minor, currency)}
                            </strong>
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="text-right">
                      <div className="font-mono text-lg font-extrabold text-[#161E46] tabular-nums">
                        {formatMinorCurrency(exp.amount_minor, currency)}
                      </div>
                    </div>

                    {!isClosed && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingExpense(exp);
                            setModalOpen(true);
                          }}
                          className="rounded-full border border-[#E6EFF3] p-1.5 text-[#161E46] hover:bg-[#F2F9FB]"
                          title="Edit expense"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(exp)}
                          disabled={deletingId === exp.id}
                          className="rounded-full border border-[#E6EFF3] p-1.5 text-[#B92D53] hover:bg-[#FFF2F5] disabled:opacity-40"
                          title="Delete expense"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <ExpenseModal
          tripId={tripId}
          currency={currency}
          members={members}
          currentMember={currentMember}
          editingExpense={editingExpense}
          defaultDate={defaultDate}
          onClose={() => setModalOpen(false)}
          onSaved={onRefresh}
          onError={onError}
        />
      )}
    </div>
  );
}
