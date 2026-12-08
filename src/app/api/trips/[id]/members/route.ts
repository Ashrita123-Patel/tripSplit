import { NextResponse } from 'next/server';
import { z } from 'zod';
import { joinTrip, updateMember } from '@/lib/db/repository';
import { getActorMemberId, handleApiError } from '@/lib/api/errorHandler';

const JoinSchema = z.object({
  display_name: z.string().min(1).max(60),
  joined_at: z.string().optional(),
  role: z.enum(['admin', 'member']).optional(),
});

const UpdateMemberSchema = z.object({
  member_id: z.string().uuid(),
  role: z.enum(['admin', 'member']).optional(),
  status: z.enum(['active', 'left']).optional(),
  joined_at: z.string().optional(),
  left_at: z.string().nullable().optional(),
  actor_member_id: z.string().uuid().optional().nullable(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = JoinSchema.parse(await req.json());
    const member = await joinTrip(id, body);
    return NextResponse.json({ member }, { status: 201 });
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
    const body = UpdateMemberSchema.parse(await req.json());
    const member = await updateMember(id, body.member_id, {
      role: body.role,
      status: body.status,
      joined_at: body.joined_at,
      left_at: body.left_at,
      actor_member_id: getActorMemberId(req, body.actor_member_id),
    });
    return NextResponse.json({ member });
  } catch (err) {
    return handleApiError(err);
  }
}
