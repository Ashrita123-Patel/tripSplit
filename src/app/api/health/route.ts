import { NextResponse } from 'next/server';
import { isSupabaseConfigured } from '@/lib/supabase/server';

export async function GET() {
  return NextResponse.json({
    ok: true,
    storage_mode: isSupabaseConfigured() ? 'supabase' : 'local',
    timestamp: new Date().toISOString(),
  });
}
