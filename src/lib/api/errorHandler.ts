import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { AppError } from '@/lib/db/errors';

export function handleApiError(err: unknown) {
  if (err instanceof AppError) {
    return NextResponse.json(
      { error: err.message, code: err.code },
      { status: err.status }
    );
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      { error: err.issues[0]?.message ?? 'Invalid request payload', code: 'VALIDATION_ERROR' },
      { status: 400 }
    );
  }
  const message = err instanceof Error ? err.message : 'Unexpected server error';
  return NextResponse.json({ error: message, code: 'INTERNAL_ERROR' }, { status: 500 });
}

export function getActorMemberId(req: Request, bodyActorId?: string | null): string | null {
  return req.headers.get('x-member-id') || bodyActorId || null;
}
