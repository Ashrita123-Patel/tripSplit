import { NextResponse } from 'next/server';
import { z } from 'zod';
import { deleteStop, insertStop, reorderStops, updateStop } from '@/lib/db/repository';
import { handleApiError } from '@/lib/api/errorHandler';
import { requireTripMember } from '@/lib/api/auth';

const TripIdSchema = z.string().uuid();
const TravelModeEnum = z.enum(['car', 'bus', 'train', 'flight', 'bike', 'walking']);

const InsertStopSchema = z.object({
  name: z.string().trim().min(1).max(120),
  insert_index: z.number().int().min(0),
  travel_mode_from_prev: TravelModeEnum.nullable().optional(),
  arrival_at: z.string().nullable().optional(),
  departure_at: z.string().nullable().optional(),
  duration_minutes: z.number().int().min(0).nullable().optional(),
  notes: z.string().max(500).optional(),
  lat: z.number().nullable().optional(),
  lng: z.number().nullable().optional(),
});

const PatchStopsSchema = z.union([
  z.object({
    action: z.literal('reorder'),
    ordered_ids: z.array(z.string().uuid()).min(2),
  }),
  z.object({
    action: z.literal('update').optional(),
    stop_id: z.string().uuid(),
    name: z.string().trim().min(1).max(120).optional(),
    travel_mode_from_prev: TravelModeEnum.nullable().optional(),
    arrival_at: z.string().nullable().optional(),
    departure_at: z.string().nullable().optional(),
    duration_minutes: z.number().int().min(0).nullable().optional(),
    notes: z.string().max(500).optional(),
    expected_version: z.number().int().positive().optional(),
  }),
]);

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const tripId = TripIdSchema.parse(id);
    const member = await requireTripMember(req, tripId);
    const body = InsertStopSchema.parse(await req.json());
    const stops = await insertStop(tripId, { ...body, actor_member_id: member.id });
    return NextResponse.json({ stops }, { status: 201 });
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
    const tripId = TripIdSchema.parse(id);
    const member = await requireTripMember(req, tripId);
    const body = PatchStopsSchema.parse(await req.json());
    if ('action' in body && body.action === 'reorder') {
      const stops = await reorderStops(tripId, body.ordered_ids, member.id);
      return NextResponse.json({ stops });
    }
    const updatePayload = body as Exclude<z.infer<typeof PatchStopsSchema>, { action: 'reorder' }>;
    const stop = await updateStop(tripId, updatePayload.stop_id, {
      ...updatePayload,
      actor_member_id: member.id,
    });
    return NextResponse.json({ stop });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const tripId = TripIdSchema.parse(id);
    const member = await requireTripMember(req, tripId);
    const { searchParams } = new URL(req.url);
    const stopId = z.string().uuid().parse(searchParams.get('stop_id'));
    const stops = await deleteStop(tripId, stopId, member.id);
    return NextResponse.json({ stops });
  } catch (err) {
    return handleApiError(err);
  }
}
