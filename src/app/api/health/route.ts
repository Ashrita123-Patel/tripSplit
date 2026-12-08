import { NextResponse } from 'next/server';
import { checkSupabaseHealth } from '@/lib/db/repository';
import { handleApiError } from '@/lib/api/errorHandler';

export async function GET() {
  try {
    const status = await checkSupabaseHealth();
    return NextResponse.json({
      ok: true,
      storage_mode: status.storage_mode,
      db_ready: status.db_ready,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
