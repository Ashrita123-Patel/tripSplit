import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getTripBundle, updateTrip } from '@/lib/db/repository';
import { getActorMemberId, handleApiError } from '@/lib/api/errorHandler';

const UpdateTripSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  status: z.enum(['active', 'closed']).optional(),
  base_currency: z.enum(['INR', 'USD', 'EUR', 'GBP', 'SGD', 'AED', 'JPY']).optional(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  expected_version: z.number().int().positive().optional(),
  actor_member_id: z.string().uuid().optional().nullable(),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const bundle = await getTripBundle(id);
    return NextResponse.json(bundle);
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
    const body = UpdateTripSchema.parse(await req.json());
    const trip = await updateTrip(id, {
      ...body,
      actor_member_id: getActorMemberId(req, body.actor_member_id),
    });
    return NextResponse.json({ trip });
  } catch (err) {
    return handleApiError(err);
  }
}
