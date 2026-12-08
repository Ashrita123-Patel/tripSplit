import { NextResponse } from 'next/server';
import { resetDemoTrip } from '@/lib/db/repository';
import { handleApiError } from '@/lib/api/errorHandler';

export async function POST() {
  try {
    const bundle = await resetDemoTrip();
    return NextResponse.json(bundle);
  } catch (err) {
    return handleApiError(err);
  }
}
