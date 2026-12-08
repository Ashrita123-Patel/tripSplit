import { NextResponse } from 'next/server';
import { z } from 'zod';
import { toggleSettlementPaid } from '@/lib/db/repository';
import { handleApiError } from '@/lib/api/errorHandler';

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
    const body = ToggleSettlementSchema.parse(await req.json());
    const payment = await toggleSettlementPaid(id, body);
    return NextResponse.json({ payment });
  } catch (err) {
    return handleApiError(err);
  }
}
