import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthorizedTripBundle, updateTrip } from '@/lib/db/repository';
import { handleApiError } from '@/lib/api/errorHandler';
import { requireTripAdmin } from '@/lib/api/auth';
import { getVerifiedMemberIdForTrip, setTripSessionCookie } from '@/lib/auth/session';

const TripIdSchema = z.string().uuid();

const UpdateTripSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  status: z.enum(['active', 'closed']).optional(),
  base_currency: z.enum(['INR', 'USD', 'EUR', 'GBP', 'SGD', 'AED', 'JPY']).optional(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  expected_version: z.number().int().positive().optional(),
});

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const tripId = TripIdSchema.parse(id);
    const memberId = getVerifiedMemberIdForTrip(req, tripId);
    const { bundle, demoDefaultMemberId } = await getAuthorizedTripBundle(tripId, memberId);
    const res = NextResponse.json(bundle);
    if (demoDefaultMemberId) {
      return setTripSessionCookie(res, req, tripId, demoDefaultMemberId);
    }
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const tripId = TripIdSchema.parse(id);
    const admin = await requireTripAdmin(req, tripId);
    const body = UpdateTripSchema.parse(await req.json());
    const trip = await updateTrip(tripId, {
      ...body,
      actor_member_id: admin.id,
    });
    return NextResponse.json({ trip });
  } catch (err) {
    return handleApiError(err);
  }
}
