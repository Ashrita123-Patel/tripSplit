'use client';

import { useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Link2,
  UserCheck,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import type {
  CurrencyCode,
  Expense,
  SettlementPayment,
  Trip,
  TripMember,
} from '@/types/trip';
import { formatMinorCurrency } from '@/lib/finance/currency';
import { computeMemberBalances } from '@/lib/finance/settlement';

interface MembersPanelProps {
  trip: Trip;
  currency: CurrencyCode;
  members: TripMember[];
  expenses: Expense[];
  settlementPayments: SettlementPayment[];
  currentMember: TripMember | null;
  onSelectMember: (memberId: string) => void;
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
}

export default function MembersPanel({
  trip,
  currency,
  members,
  expenses,
  settlementPayments,
  currentMember,
  onSelectMember,
  onRefresh,
  onError,
}: MembersPanelProps) {
  const isAdmin = currentMember?.role === 'admin';
  const balances = computeMemberBalances(members, expenses, settlementPayments);

  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);

  // Add member directly (helpful for quick group setup or testing late joiners)
  const [newName, setNewName] = useState('');
  const [newJoinedAt, setNewJoinedAt] = useState('');
  const [addingMember, setAddingMember] = useState(false);

  // Leave date modal state
  const [leavingTarget, setLeavingTarget] = useState<TripMember | null>(null);
  const [leaveDateTime, setLeaveDateTime] = useState('');

  const copyToClipboard = async (value: string, type: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 1800);
    } catch {
      onError('Could not copy to clipboard.');
    }
  };

  const inviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/join/${trip.join_code}`
      : `/join/${trip.join_code}`;

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setAddingMember(true);
    try {
      const res = await fetch(`/api/trips/${trip.id}/members`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          display_name: newName.trim(),
          joined_at: newJoinedAt ? new Date(newJoinedAt).toISOString() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add member');
      setNewName('');
      setNewJoinedAt('');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not add member');
    } finally {
      setAddingMember(false);
    }
  };

  const handleUpdateMember = async (
    memberId: string,
    patch: {
      role?: 'admin' | 'member';
      status?: 'active' | 'left';
      left_at?: string | null;
    }
  ) => {
    setBusyMemberId(memberId);
    try {
      const res = await fetch(`/api/trips/${trip.id}/members`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(currentMember?.id ? { 'x-member-id': currentMember.id } : {}),
        },
        body: JSON.stringify({
          member_id: memberId,
          ...patch,
          actor_member_id: currentMember?.id ?? null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update member');
      setLeavingTarget(null);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not update member');
    } finally {
      setBusyMemberId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Shareable Invite Box */}
      <div className="rounded-2xl border border-[#B4E5E2] bg-gradient-to-r from-[#EFFAF9] via-white to-[#F2F9FB] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-extrabold text-[#161E46]">Invite Friends to Collaborate</h2>
            <p className="mt-0.5 text-xs text-[#6D7593]">
              Share the join code or link. Late joiners automatically record their join timestamp.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => copyToClipboard(trip.join_code, 'code')}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#B4E5E2] bg-white px-3.5 py-2 font-mono text-xs font-bold text-[#15827F] shadow-2xs hover:bg-[#DFF4F2]"
            >
              {copiedType === 'code' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              Code: {trip.join_code}
            </button>
            <button
              type="button"
              onClick={() => copyToClipboard(inviteUrl, 'link')}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1B9C99] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#15827F]"
            >
              {copiedType === 'link' ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
              {copiedType === 'link' ? 'Copied Invite Link' : 'Copy Invite Link'}
            </button>
          </div>
        </div>
      </div>

      {/* Live Running Balances */}
      <div>
        <h3 className="text-lg font-extrabold text-[#161E46]">Live Running Balances</h3>
        <p className="text-sm text-[#6D7593]">
          Real-time net position: positive means the group owes them; negative means they owe the group.
        </p>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {balances.map((b) => {
            const isPositive = b.net_balance_minor > 0;
            const isNegative = b.net_balance_minor < 0;
            return (
              <div
                key={b.member_id}
                className="rounded-2xl border border-[#E6EFF3] bg-white p-4 shadow-[0_4px_16px_rgba(22,30,70,0.03)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-white"
                      style={{ backgroundColor: b.avatar_color }}
                    >
                      {b.display_name.charAt(0).toUpperCase()}
                    </span>
                    <div>
                      <p className="text-sm font-extrabold text-[#161E46]">{b.display_name}</p>
                      <p className="text-[11px] text-[#6D7593]">
                        {b.role === 'admin' ? 'Trip Admin' : 'Member'}
                        {b.status === 'left' ? ' · Left' : ''}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-3 border-t border-[#E6EFF3] pt-3">
                  <div
                    className={`font-mono text-lg font-extrabold tabular-nums ${
                      isPositive
                        ? 'text-[#15827F]'
                        : isNegative
                          ? 'text-[#B92D53]'
                          : 'text-[#6D7593]'
                    }`}
                  >
                    {formatMinorCurrency(b.net_balance_minor, currency, { showSign: true })}
                  </div>
                  <p className="text-[11px] font-semibold text-[#6D7593]">
                    {isPositive ? 'Gets back' : isNegative ? 'Owes group' : 'All settled'}
                  </p>
                </div>

                <div className="mt-2 flex items-center justify-between text-[11px] text-[#6D7593] tabular-nums">
                  <span>Paid: {formatMinorCurrency(b.total_paid_minor, currency)}</span>
                  <span>Share: {formatMinorCurrency(b.total_consumed_minor, currency)}</span>
                </div>
                {(b.settled_paid_minor > 0 || b.settled_received_minor > 0) && (
                  <div className="mt-1 flex items-center justify-between text-[11px] font-bold text-[#15827F] tabular-nums">
                    <span>
                      {b.settled_paid_minor > 0
                        ? `Settled paid: ${formatMinorCurrency(b.settled_paid_minor, currency)}`
                        : ''}
                    </span>
                    <span>
                      {b.settled_received_minor > 0
                        ? `Received: ${formatMinorCurrency(b.settled_received_minor, currency)}`
                        : ''}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Member Directory & Admin Controls */}
      <div className="rounded-2xl border border-[#E6EFF3] bg-white p-4 sm:p-5 shadow-[0_4px_16px_rgba(22,30,70,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6EFF3] pb-3">
          <div>
            <h3 className="text-base font-extrabold text-[#161E46]">
              Group Members ({members.length})
            </h3>
            <p className="text-xs text-[#6D7593]">
              Admins can mark members as left/inactive from a given date or manage roles.
            </p>
          </div>
        </div>

        <div className="mt-3 divide-y divide-[#E6EFF3]">
          {members.map((m) => {
            const isSelf = currentMember?.id === m.id;
            return (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="flex items-center gap-3">
                  <span
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold text-white"
                    style={{ backgroundColor: m.avatar_color }}
                  >
                    {m.display_name.charAt(0).toUpperCase()}
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-extrabold text-[#161E46]">{m.display_name}</span>
                      {m.role === 'admin' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#D2F0F7] px-2.5 py-0.5 text-[10px] font-bold text-[#161E46]">
                          <Crown className="h-3 w-3 text-[#1B9C99]" /> Admin
                        </span>
                      )}
                      {m.status === 'left' ? (
                        <span className="rounded-full bg-[#FEF5CC] px-2.5 py-0.5 text-[10px] font-bold text-[#8E6A06]">
                          Left Trip
                        </span>
                      ) : (
                        <span className="rounded-full bg-[#DFF4F2] px-2.5 py-0.5 text-[10px] font-bold text-[#15827F]">
                          Active
                        </span>
                      )}
                      {isSelf && (
                        <span className="rounded-full bg-[#161E46] px-2.5 py-0.5 text-[10px] font-bold text-white">
                          Acting As
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-[#6D7593]">
                      Joined: {new Date(m.joined_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                      {m.left_at && (
                        <>
                          {' · '}Left:{' '}
                          {new Date(m.left_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                        </>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {!isSelf && (
                    <button
                      type="button"
                      onClick={() => onSelectMember(m.id)}
                      className="rounded-full border border-[#D9E7ED] px-3 py-1.5 text-xs font-bold text-[#161E46] hover:bg-[#F2F9FB]"
                    >
                      Act as {m.display_name}
                    </button>
                  )}

                  {isAdmin && (
                    <>
                      {m.status === 'active' ? (
                        <button
                          type="button"
                          disabled={busyMemberId === m.id}
                          onClick={() => {
                            setLeavingTarget(m);
                            setLeaveDateTime(new Date().toISOString().slice(0, 16));
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-[#F6DF78] bg-[#FEF5CC] px-3 py-1.5 text-xs font-bold text-[#8E6A06] hover:bg-[#FBE067]"
                        >
                          <UserMinus className="h-3.5 w-3.5" />
                          Mark Left
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyMemberId === m.id}
                          onClick={() =>
                            handleUpdateMember(m.id, { status: 'active', left_at: null })
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-[#B4E5E2] bg-[#DFF4F2] px-3 py-1.5 text-xs font-bold text-[#15827F] hover:bg-[#CBECE9]"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          Reactivate
                        </button>
                      )}

                      {!isSelf && (
                        <button
                          type="button"
                          disabled={busyMemberId === m.id}
                          onClick={() =>
                            handleUpdateMember(m.id, {
                              role: m.role === 'admin' ? 'member' : 'admin',
                            })
                          }
                          className="rounded-full border border-[#D9E7ED] px-3 py-1.5 text-xs font-bold text-[#6D7593] hover:bg-[#F2F9FB] hover:text-[#161E46]"
                        >
                          {m.role === 'admin' ? 'Make Member' : 'Make Admin'}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Add Member Inline Form */}
        {trip.status === 'active' && (
          <form
            onSubmit={handleAddMember}
            className="mt-4 flex flex-wrap items-end gap-2 border-t border-[#E6EFF3] pt-4"
          >
            <div className="flex-1 min-w-[160px]">
              <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6D7593]">
                Add Member / Late Joiner
              </label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Friend's name (e.g., Kabir)"
                className="mt-1 w-full rounded-xl border border-[#D9E7ED] px-3 py-2 text-sm text-[#161E46] focus:border-[#1B9C99] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6D7593]">
                Join Date/Time (Optional, defaults to now)
              </label>
              <input
                type="datetime-local"
                value={newJoinedAt}
                onChange={(e) => setNewJoinedAt(e.target.value)}
                className="mt-1 rounded-xl border border-[#D9E7ED] px-3 py-2 text-sm text-[#161E46] focus:border-[#1B9C99] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={addingMember}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1B9C99] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#15827F] disabled:opacity-50"
            >
              <UserPlus className="h-4 w-4" />
              {addingMember ? 'Adding…' : 'Add to Trip'}
            </button>
          </form>
        )}
      </div>

      {/* Mark Member Left Modal */}
      {leavingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#161E46]/45 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl border border-[#E6EFF3] bg-white p-6 shadow-xl">
            <h3 className="text-lg font-extrabold text-[#161E46]">
              Mark {leavingTarget.display_name} as Left
            </h3>
            <p className="mt-1 text-xs text-[#6D7593]">
              Expenses dated after this exit date/time will automatically exclude{' '}
              {leavingTarget.display_name} by default.
            </p>
            <div className="mt-4">
              <label className="block text-xs font-bold uppercase tracking-wide text-[#6D7593]">
                Exit Date & Time
              </label>
              <input
                type="datetime-local"
                value={leaveDateTime}
                onChange={(e) => setLeaveDateTime(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#D9E7ED] px-3 py-2 text-sm text-[#161E46] focus:border-[#1B9C99] focus:outline-none"
              />
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLeavingTarget(null)}
                className="rounded-full border border-[#D9E7ED] px-4 py-2 text-sm font-semibold text-[#6D7593] hover:bg-[#F5FAFC]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyMemberId === leavingTarget.id}
                onClick={() =>
                  handleUpdateMember(leavingTarget.id, {
                    status: 'left',
                    left_at: leaveDateTime
                      ? new Date(leaveDateTime).toISOString()
                      : new Date().toISOString(),
                  })
                }
                className="rounded-full bg-[#FBE067] px-5 py-2 text-sm font-extrabold text-[#161E46] hover:bg-[#F5D342]"
              >
                Confirm Exit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
