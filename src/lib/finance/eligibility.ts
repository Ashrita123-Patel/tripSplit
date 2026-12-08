import type { TripMember } from '@/types/trip';

export type EligibilityReason = 'not_joined_yet' | 'already_left';

export interface EligibilityResult {
  eligible: boolean;
  reason?: EligibilityReason;
}

function isDateOnlyOrMidnight(isoOrDate: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(isoOrDate) || /T00:00:00(\.000)?(Z|[+-]\d{2}:\d{2})?$/.test(isoOrDate);
}

function toDayString(isoOrDate: string): string {
  return isoOrDate.slice(0, 10);
}

/**
 * Determines whether a member is eligible by default for an expense at `expenseAt`.
 *
 * Rules:
 * - Late joiner: members joining after the expense date/time are excluded by default.
 * - Early leaver: members marked as left before the expense date/time are excluded by default.
 * - Date-only inputs compare on calendar day (`YYYY-MM-DD`) so a member joining on Day 4
 *   is included in Day 4 expenses even when the user picks a date without specifying hours.
 */
export function isMemberEligibleForExpense(
  member: Pick<TripMember, 'joined_at' | 'left_at' | 'status'>,
  expenseAt: string
): EligibilityResult {
  const useDayComparison = isDateOnlyOrMidnight(expenseAt);

  if (useDayComparison) {
    const expDay = toDayString(expenseAt);
    const joinDay = toDayString(member.joined_at);
    if (expDay < joinDay) {
      return { eligible: false, reason: 'not_joined_yet' };
    }
    if (member.left_at) {
      const leaveDay = toDayString(member.left_at);
      if (expDay > leaveDay) {
        return { eligible: false, reason: 'already_left' };
      }
    }
    return { eligible: true };
  }

  const expTime = Date.parse(expenseAt);
  const joinTime = Date.parse(member.joined_at);

  if (Number.isFinite(expTime) && Number.isFinite(joinTime) && expTime < joinTime) {
    // Same-day join fallback if expenseAt wasn't explicitly earlier than join by more than date boundary
    return { eligible: false, reason: 'not_joined_yet' };
  }

  if (member.left_at) {
    const leaveTime = Date.parse(member.left_at);
    if (Number.isFinite(expTime) && Number.isFinite(leaveTime) && expTime > leaveTime) {
      return { eligible: false, reason: 'already_left' };
    }
  }

  return { eligible: true };
}

export function getDefaultEligibleMemberIds(
  members: Array<Pick<TripMember, 'id' | 'joined_at' | 'left_at' | 'status'>>,
  expenseAt: string
): string[] {
  return members
    .filter((m) => isMemberEligibleForExpense(m, expenseAt).eligible)
    .map((m) => m.id);
}

/**
 * Resolves automatic Equal Split participants when none are manually selected:
 * 1. All members eligible at `expenseAt`
 * 2. Fallback to members whose join/leave calendar day covers `expenseAt`
 * 3. Final fallback to the payer (or first member) for pre-trip upfront bookings
 */
export function getAutoSplitMemberIds(
  members: Array<Pick<TripMember, 'id' | 'joined_at' | 'left_at' | 'status'>>,
  expenseAt: string,
  paidByMemberId?: string
): string[] {
  const eligible = getDefaultEligibleMemberIds(members, expenseAt);
  if (eligible.length > 0) return eligible;

  const expDay = toDayString(expenseAt);
  const sameDayEligible = members
    .filter((m) => {
      if (toDayString(m.joined_at) > expDay) return false;
      if (m.left_at && toDayString(m.left_at) < expDay) return false;
      return true;
    })
    .map((m) => m.id);
  if (sameDayEligible.length > 0) return sameDayEligible;

  if (paidByMemberId && members.some((m) => m.id === paidByMemberId)) {
    return [paidByMemberId];
  }
  return members.length > 0 ? [members[0].id] : [];
}
