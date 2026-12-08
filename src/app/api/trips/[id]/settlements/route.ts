import { NextResponse } from 'next/server';
import { z } from 'zod';
import { toggleSettlementPaid } from '@/lib/db/repository';
import { handleApiError } from '@/lib/api/errorHandler';
import { requireTripMember } from '@/lib/api/auth';

const TripIdSchema = z.string().uuid();

const ToggleSettlementSchema = z.object({
  from_member_id: z.string().uuid(),
  to_member_id: z.string().uuid(),
  amount_minor: z.number().int().positive(),
  is_marked_paid: z.boolean(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const tripId = TripIdSchema.parse(id);
    const member = await requireTripMember(req, tripId);
    const body = ToggleSettlementSchema.parse(await req.json());
    const payment = await toggleSettlementPaid(tripId, {
      ...body,
      actor_member_id: member.id,
    });
    return NextResponse.json({ payment });
  } catch (err) {
    return handleApiError(err);
  }
}
