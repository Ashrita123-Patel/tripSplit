import { NextResponse } from 'next/server';
import { z } from 'zod';
import { joinTrip, updateMember } from '@/lib/db/repository';
import { handleApiError } from '@/lib/api/errorHandler';
import { requireTripAdmin } from '@/lib/api/auth';
import { enforceCsrfOrigin } from '@/lib/api/csrf';
import { enforceRateLimit } from '@/lib/api/rateLimit';
import { getVerifiedMemberIdForTrip, setTripSessionCookie } from '@/lib/auth/session';

const TripIdSchema = z.string().uuid();

// Public join schema intentionally omits `role` — all joiners always receive `role: 'member'`.
const JoinSchema = z.object({
  display_name: z.string().trim().min(1).max(60),
  joined_at: z.string().optional(),
});

const UpdateMemberSchema = z.object({
  member_id: z.string().uuid(),
  role: z.enum(['admin', 'member']).optional(),
  status: z.enum(['active', 'left']).optional(),
  joined_at: z.string().optional(),
  left_at: z.string().nullable().optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    enforceCsrfOrigin(req);
    enforceRateLimit(req, 'join_trip', { limit: 20, windowMs: 60_000 });
    const { id } = await context.params;
    const tripId = TripIdSchema.parse(id);
    const body = JoinSchema.parse(await req.json());
    const existingMemberId = getVerifiedMemberIdForTrip(req, tripId);

    const member = await joinTrip(
      tripId,
      {
        display_name: body.display_name,
        joined_at: body.joined_at,
      },
      existingMemberId
    );
    const res = NextResponse.json({ member }, { status: 201 });
    return setTripSessionCookie(res, req, tripId, member.id);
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
    const body = UpdateMemberSchema.parse(await req.json());
    const member = await updateMember(tripId, body.member_id, {
      role: body.role,
      status: body.status,
      joined_at: body.joined_at,
      left_at: body.left_at,
      actor_member_id: admin.id,
    });
    return NextResponse.json({ member });
  } catch (err) {
    return handleApiError(err);
  }
}
