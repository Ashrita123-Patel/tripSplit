import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { AppError } from '@/lib/db/errors';

function isMissingSchemaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string };
  const msg = e.message ?? '';
  return (
    e.code === 'PGRST205' ||
    e.code === '42P01' ||
    /could not find the table/i.test(msg) ||
    /schema cache/i.test(msg) ||
    /relation .* does not exist/i.test(msg)
  );
}

export function handleApiError(err: unknown) {
  if (err instanceof AppError) {
    if (err.status >= 500) {
      console.error('[TripSplit Server Error]', err.code, err.message);
    }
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

  if (isMissingSchemaError(err)) {
    console.error('[TripSplit DB Schema Missing]', err);
    return NextResponse.json(
      {
        error: 'Database schema is not initialized. Please run supabase/schema.sql in your Supabase SQL Editor.',
        code: 'DB_NOT_INITIALIZED',
      },
      { status: 503 }
    );
  }

  console.error('[TripSplit Unexpected Error]', err);
  return NextResponse.json(
    { error: 'An unexpected server error occurred. Please try again.', code: 'INTERNAL_ERROR' },
    { status: 500 }
  );
}
