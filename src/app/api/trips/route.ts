import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createTrip, getTripByJoinCode, listTrips } from '@/lib/db/repository';
import { handleApiError } from '@/lib/api/errorHandler';

const CreateTripSchema = z.object({
  name: z.string().min(2).max(120),
  origin: z.string().min(1).max(100),
  destination: z.string().min(1).max(100),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  base_currency: z.enum(['INR', 'USD', 'EUR', 'GBP', 'SGD', 'AED', 'JPY']).default('INR'),
  creator_name: z.string().min(1).max(60),
  initial_travel_mode: z.enum(['car', 'bus', 'train', 'flight', 'bike', 'walking']).optional(),
});

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const code = searchParams.get('code');
    if (code) {
      const bundle = await getTripByJoinCode(code);
      return NextResponse.json(bundle);
    }
    const result = await listTrips();
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const body = CreateTripSchema.parse(await req.json());
    if (body.end_date < body.start_date) {
      return NextResponse.json(
        { error: 'End date cannot be earlier than start date', code: 'VALIDATION_ERROR' },
        { status: 400 }
      );
    }
    const result = await createTrip(body);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
