import type { SplitType } from '@/types/trip';

export interface SplitAllocation {
  member_id: string;
  share_minor: number;
  is_explicit_override: boolean;
}

/**
 * Deterministically divides `amountMinor` equally among `participantIds`.
 * Any remainder minor units (e.g., 10000 / 3 -> remainder 1) are distributed +1
 * across participants in deterministic sorted order (non-payers first, then by member_id)
 * so the sum ALWAYS equals `amountMinor` exactly.
 */
export function computeEqualSplits(
  amountMinor: number,
  participantIds: string[],
  options?: {
    paidByMemberId?: string;
    overrideMemberIds?: Set<string>;
  }
): SplitAllocation[] {
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    throw new Error('Expense amount must be a positive integer in minor units');
  }
  const uniqueIds = Array.from(new Set(participantIds));
  if (uniqueIds.length === 0) {
    throw new Error('At least one participant must be selected for the split');
  }

  const n = uniqueIds.length;
  const base = Math.floor(amountMinor / n);
  const remainder = amountMinor % n;

  // Deterministic ordering: non-payers sorted lexicographically first, payer last
  // so repeated equal splits remain stable and predictable.
  const payerId = options?.paidByMemberId;
  const ordered = [...uniqueIds].sort((a, b) => {
    if (payerId) {
      if (a === payerId && b !== payerId) return 1;
      if (b === payerId && a !== payerId) return -1;
    }
    return a.localeCompare(b);
  });

  const allocations = ordered.map((memberId, index) => ({
    member_id: memberId,
    share_minor: base + (index < remainder ? 1 : 0),
    is_explicit_override: options?.overrideMemberIds?.has(memberId) ?? false,
  }));

  // Preserve original participant selection order in return value
  const byId = new Map(allocations.map((a) => [a.member_id, a]));
  return uniqueIds
    .map((id) => byId.get(id))
    .filter((allocation): allocation is SplitAllocation => allocation !== undefined);
}

/**
 * Validates exact split allocations and verifies their sum matches `amountMinor`.
 */
export function validateExactSplits(
  amountMinor: number,
  exactShares: Array<{ member_id: string; share_minor: number; is_explicit_override?: boolean }>
): SplitAllocation[] {
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    throw new Error('Expense amount must be positive');
  }
  if (exactShares.length === 0) {
    throw new Error('Exact split requires at least one participant');
  }

  const seen = new Set<string>();
  let sum = 0;
  const result: SplitAllocation[] = [];

  for (const item of exactShares) {
    if (seen.has(item.member_id)) {
      throw new Error('Duplicate participant in exact split');
    }
    seen.add(item.member_id);
    if (!Number.isInteger(item.share_minor) || item.share_minor < 0) {
      throw new Error('Each split share must be a non-negative integer');
    }
    sum += item.share_minor;
    if (item.share_minor > 0) {
      result.push({
        member_id: item.member_id,
        share_minor: item.share_minor,
        is_explicit_override: Boolean(item.is_explicit_override),
      });
    }
  }

  if (sum !== amountMinor) {
    throw new Error(
      `Exact split sum (${sum}) does not match expense total (${amountMinor})`
    );
  }
  if (result.length === 0) {
    throw new Error('At least one participant must have a non-zero share');
  }
  return result;
}

export function buildSplits(params: {
  splitType: SplitType;
  amountMinor: number;
  paidByMemberId: string;
  participantIds?: string[];
  exactShares?: Array<{ member_id: string; share_minor: number; is_explicit_override?: boolean }>;
  overrideMemberIds?: Set<string>;
}): SplitAllocation[] {
  if (params.splitType === 'equal') {
    return computeEqualSplits(params.amountMinor, params.participantIds ?? [], {
      paidByMemberId: params.paidByMemberId,
      overrideMemberIds: params.overrideMemberIds,
    });
  }
  return validateExactSplits(params.amountMinor, params.exactShares ?? []);
}
