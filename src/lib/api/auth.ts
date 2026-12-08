import { enforceCsrfOrigin } from '@/lib/api/csrf';
import { getVerifiedMemberIdForTrip } from '@/lib/auth/session';
import { UnauthorizedError } from '@/lib/db/errors';
import { assertAdminMember, assertTripMember } from '@/lib/db/repository';
import type { TripMember } from '@/types/trip';

export async function requireTripMember(req: Request, tripId: string): Promise<TripMember> {
  enforceCsrfOrigin(req);
  const memberId = getVerifiedMemberIdForTrip(req, tripId);
  if (!memberId) {
    throw new UnauthorizedError('Please join this trip to view or modify its data.');
  }
  return assertTripMember(tripId, memberId);
}

export async function requireTripAdmin(req: Request, tripId: string): Promise<TripMember> {
  enforceCsrfOrigin(req);
  const memberId = getVerifiedMemberIdForTrip(req, tripId);
  if (!memberId) {
    throw new UnauthorizedError('Please sign in as a Trip Admin to perform this action.');
  }
  return assertAdminMember(tripId, memberId);
}
