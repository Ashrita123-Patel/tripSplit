import { NextResponse } from 'next/server';
import { z } from 'zod';
import { switchDemoMember } from '@/lib/db/repository';
import { handleApiError } from '@/lib/api/errorHandler';
import { enforceCsrfOrigin } from '@/lib/api/csrf';
import { setTripSessionCookie } from '@/lib/auth/session';

const ActAsSchema = z.object({
  trip_id: z.string().uuid(),
  member_id: z.string().uuid(),
});

export async function POST(req: Request) {
  try {
    enforceCsrfOrigin(req);
    const body = ActAsSchema.parse(await req.json());
    const member = await switchDemoMember(body.trip_id, body.member_id);
    const res = NextResponse.json({ member });
    return setTripSessionCookie(res, req, body.trip_id, member.id);
  } catch (err) {
    return handleApiError(err);
  }
}
