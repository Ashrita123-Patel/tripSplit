import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createTrip,
  getInvitePreviewByJoinCode,
  listTrips,
} from '@/lib/db/repository';
import { handleApiError } from '@/lib/api/errorHandler';
import { enforceCsrfOrigin } from '@/lib/api/csrf';
import { enforceRateLimit } from '@/lib/api/rateLimit';
import {
  getSessionMemberships,
  setTripSessionCookie,
} from '@/lib/auth/session';

const CreateTripSchema = z.object({
  name: z.string().trim().min(2).max(120),
  origin: z.string().trim().min(1).max(100),
  destination: z.string().trim().min(1).max(100),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  base_currency: z.enum(['INR', 'USD', 'EUR', 'GBP', 'SGD', 'AED', 'JPY']).default('INR'),
  creator_name: z.string().trim().min(1).max(60),
  initial_travel_mode: z.enum(['car', 'bus', 'train', 'flight', 'bike', 'walking']).optional(),
});

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const code = searchParams.get('code');
    const memberships = getSessionMemberships(req);

    if (code) {
      enforceRateLimit(req, 'invite_lookup', { limit: 30, windowMs: 60_000 });
      const cleanCode = code.trim();
      if (cleanCode.length < 3 || cleanCode.length > 20) {
        return NextResponse.json(
          { error: 'Invalid join code format.', code: 'VALIDATION_ERROR' },
          { status: 400 }
        );
      }

      // First look up preview; pass verified member ID if already a member of that trip
      const initialPreview = await getInvitePreviewByJoinCode(cleanCode);
      const existingMemberId = memberships[initialPreview.trip.id] ?? null;
      const preview = existingMemberId
        ? await getInvitePreviewByJoinCode(cleanCode, existingMemberId)
        : initialPreview;
      return NextResponse.json(preview);
    }

    const result = await listTrips(memberships);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    enforceCsrfOrigin(req);
    enforceRateLimit(req, 'create_trip', { limit: 15, windowMs: 60_000 });
    const body = CreateTripSchema.parse(await req.json());
    if (body.end_date < body.start_date) {
      return NextResponse.json(
        { error: 'End date cannot be earlier than start date', code: 'VALIDATION_ERROR' },
        { status: 400 }
      );
    }
    const result = await createTrip(body);
    const res = NextResponse.json(result, { status: 201 });
    return setTripSessionCookie(res, req, result.bundle.trip.id, result.creator_member.id);
  } catch (err) {
    return handleApiError(err);
  }
}
