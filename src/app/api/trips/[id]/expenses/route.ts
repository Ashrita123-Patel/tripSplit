import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createExpense, deleteExpense, updateExpense } from '@/lib/db/repository';
import { handleApiError } from '@/lib/api/errorHandler';
import { requireTripMember } from '@/lib/api/auth';

const TripIdSchema = z.string().uuid();

const ExpensePayloadSchema = z.object({
  title: z.string().trim().min(1).max(160),
  amount_minor: z.number().int().positive(),
  category: z.enum(['stay', 'food', 'transport', 'activities', 'shopping', 'other']),
  expense_at: z.string().min(8),
  paid_by_member_id: z.string().uuid(),
  split_type: z.enum(['equal', 'exact']),
  is_fixed_upfront: z.boolean().optional(),
  admin_override_eligibility: z.boolean().optional(),
  participant_ids: z.array(z.string().uuid()).optional(),
  exact_shares: z
    .array(
      z.object({
        member_id: z.string().uuid(),
        share_minor: z.number().int().min(0),
        is_explicit_override: z.boolean().optional(),
      })
    )
    .optional(),
  override_member_ids: z.array(z.string().uuid()).optional(),
  notes: z.string().max(500).optional(),
});

const UpdateExpenseSchema = ExpensePayloadSchema.extend({
  expense_id: z.string().uuid(),
  expected_version: z.number().int().positive().optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const tripId = TripIdSchema.parse(id);
    const member = await requireTripMember(req, tripId);
    const body = ExpensePayloadSchema.parse(await req.json());
    const expense = await createExpense(tripId, {
      ...body,
      created_by_member_id: member.id,
    });
    return NextResponse.json({ expense }, { status: 201 });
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
    const member = await requireTripMember(req, tripId);
    const body = UpdateExpenseSchema.parse(await req.json());
    const expense = await updateExpense(tripId, body.expense_id, {
      ...body,
      actor_member_id: member.id,
    });
    return NextResponse.json({ expense });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const tripId = TripIdSchema.parse(id);
    const member = await requireTripMember(req, tripId);
    const { searchParams } = new URL(req.url);
    const expenseId = z.string().uuid().parse(searchParams.get('expense_id'));
    await deleteExpense(tripId, expenseId, member.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
