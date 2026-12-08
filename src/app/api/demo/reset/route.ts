import { NextResponse } from 'next/server';
import { resetDemoTrip } from '@/lib/db/repository';
import { handleApiError } from '@/lib/api/errorHandler';
import { enforceCsrfOrigin } from '@/lib/api/csrf';
import { enforceRateLimit } from '@/lib/api/rateLimit';
import { ForbiddenError } from '@/lib/db/errors';
import { DEMO_TRIP_ID } from '@/lib/db/demoSeed';
import { setTripSessionCookie } from '@/lib/auth/session';

function isDemoResetAllowed(): boolean {
  if (process.env.ALLOW_DEMO_RESET === 'false') return false;
  if (process.env.ALLOW_DEMO_RESET === 'true') return true;
  return process.env.NODE_ENV !== 'production';
}

export async function POST(req: Request) {
  try {
    enforceCsrfOrigin(req);
    enforceRateLimit(req, 'demo_reset', { limit: 6, windowMs: 60_000 });
    if (!isDemoResetAllowed()) {
      throw new ForbiddenError('Demo reset is disabled in this production environment.');
    }
    const bundle = await resetDemoTrip();
    const admin = bundle.members.find((m) => m.role === 'admin') ?? bundle.members[0];
    const res = NextResponse.json(bundle);
    if (admin) {
      return setTripSessionCookie(res, req, DEMO_TRIP_ID, admin.id);
    }
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
