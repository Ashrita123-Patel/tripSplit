import crypto from 'node:crypto';
import type {
  CurrencyCode,
  Expense,
  ExpenseCategory,
  InvitePreview,
  MemberRole,
  MemberStatus,
  SettlementPayment,
  SplitType,
  TravelMode,
  Trip,
  TripBundle,
  TripMember,
  TripStatus,
  TripStop,
} from '@/types/trip';
import { getServerSupabaseClient } from '@/lib/supabase/server';
import { buildSplits } from '@/lib/finance/splits';
import { getAutoSplitMemberIds, isMemberEligibleForExpense } from '@/lib/finance/eligibility';
import { resolveStopCoordinates } from '@/lib/geo/stops';
import { createDemoSeedData, DEMO_TRIP_ID } from './demoSeed';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  UnauthorizedError,
} from './errors';
import { persistLocalDb, readLocalDb, resetDemoInLocalDb } from './localStore';

const AVATAR_COLORS = [
  '#4F46E5',
  '#059669',
  '#D97706',
  '#E11D48',
  '#0284C7',
  '#7C3AED',
  '#0D9488',
  '#EA580C',
];

let demoSeedInFlight: Promise<TripBundle> | null = null;

function throwSupabaseError(error: { code?: string; message?: string }): never {
  const msg = error.message ?? '';
  if (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    /could not find the table/i.test(msg) ||
    /schema cache/i.test(msg) ||
    /relation .* does not exist/i.test(msg)
  ) {
    console.error('[TripSplit DB Schema Missing]', error);
    throw new ServiceUnavailableError(
      'Database schema is not initialized. Please run supabase/schema.sql in your Supabase SQL Editor.',
      'DB_NOT_INITIALIZED'
    );
  }
  console.error('[TripSplit DB Error]', error);
  throw new AppError('Database operation failed. Please try again.', 500, 'DB_ERROR');
}

function generateJoinCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return code;
}

function normalizeStopsList(stops: TripStop[]): TripStop[] {
  const sorted = [...stops].sort((a, b) => a.order_index - b.order_index);
  return sorted.map((stop, idx) => ({
    ...stop,
    order_index: idx,
    stop_type:
      idx === 0
        ? 'origin'
        : idx === sorted.length - 1
          ? 'destination'
          : 'stop',
    travel_mode_from_prev: idx === 0 ? null : stop.travel_mode_from_prev ?? 'car',
  }));
}

async function fetchTripBundleUnchecked(tripId: string): Promise<TripBundle> {
  const supabase = getServerSupabaseClient();
  if (!supabase) {
    const db = readLocalDb();
    const trip = db.trips.find((t) => t.id === tripId);
    if (!trip) throw new NotFoundError('Trip not found');
    return {
      trip,
      members: db.members
        .filter((m) => m.trip_id === tripId)
        .sort((a, b) => a.joined_at.localeCompare(b.joined_at)),
      stops: normalizeStopsList(db.stops.filter((s) => s.trip_id === tripId)),
      expenses: db.expenses
        .filter((e) => e.trip_id === tripId)
        .sort((a, b) => b.expense_at.localeCompare(a.expense_at)),
      settlement_payments: db.settlement_payments.filter((p) => p.trip_id === tripId),
      storage_mode: 'local',
    };
  }

  const [tripRes, membersRes, stopsRes, expensesRes, paymentsRes] = await Promise.all([
    supabase.from('trips').select('*').eq('id', tripId).maybeSingle(),
    supabase
      .from('trip_members')
      .select('*')
      .eq('trip_id', tripId)
      .order('joined_at', { ascending: true }),
    supabase
      .from('trip_stops')
      .select('*')
      .eq('trip_id', tripId)
      .order('order_index', { ascending: true }),
    supabase
      .from('expenses')
      .select('*')
      .eq('trip_id', tripId)
      .order('expense_at', { ascending: false }),
    supabase.from('settlement_payments').select('*').eq('trip_id', tripId),
  ]);

  if (tripRes.error) throwSupabaseError(tripRes.error);
  if (!tripRes.data) throw new NotFoundError('Trip not found');
  if (membersRes.error) throwSupabaseError(membersRes.error);
  if (stopsRes.error) throwSupabaseError(stopsRes.error);
  if (expensesRes.error) throwSupabaseError(expensesRes.error);
  if (paymentsRes.error) throwSupabaseError(paymentsRes.error);

  const rawExpenses = (expensesRes.data ?? []) as Array<Omit<Expense, 'splits'>>;
  const expenseIds = rawExpenses.map((e) => e.id);
  const splitsByExpense = new Map<string, Expense['splits']>();

  if (expenseIds.length > 0) {
    const { data: splitsData, error: splitsErr } = await supabase
      .from('expense_splits')
      .select('*')
      .in('expense_id', expenseIds);
    if (splitsErr) throwSupabaseError(splitsErr);

    for (const sp of splitsData ?? []) {
      const list = splitsByExpense.get(sp.expense_id) ?? [];
      list.push(sp);
      splitsByExpense.set(sp.expense_id, list);
    }
  }

  const expenses: Expense[] = rawExpenses.map((e) => ({
    ...e,
    amount_minor: Number(e.amount_minor),
    splits: (splitsByExpense.get(e.id) ?? []).map((sp) => ({
      ...sp,
      share_minor: Number(sp.share_minor),
    })),
  }));

  return {
    trip: tripRes.data as Trip,
    members: (membersRes.data ?? []) as TripMember[],
    stops: normalizeStopsList((stopsRes.data ?? []) as TripStop[]),
    expenses,
    settlement_payments: ((paymentsRes.data ?? []) as SettlementPayment[]).map((p) => ({
      ...p,
      amount_minor: Number(p.amount_minor),
    })),
    storage_mode: 'supabase',
  };
}

async function resetDemoInSupabase(): Promise<TripBundle> {
  const supabase = getServerSupabaseClient();
  if (!supabase) {
    return resetDemoInLocalDb();
  }

  if (demoSeedInFlight) {
    return demoSeedInFlight;
  }

  demoSeedInFlight = (async () => {
    const demo = createDemoSeedData();

    // Verify table exists cleanly before attempting delete/insert
    const { error: probeErr } = await supabase.from('trips').select('id').limit(1);
    if (probeErr) throwSupabaseError(probeErr);

    // Only delete the demo trip itself (is_demo = true), never touch real user trips
    const { error: delByIdErr } = await supabase
      .from('trips')
      .delete()
      .eq('id', DEMO_TRIP_ID)
      .eq('is_demo', true);
    if (delByIdErr) throwSupabaseError(delByIdErr);

    const { error: delByCodeErr } = await supabase
      .from('trips')
      .delete()
      .eq('join_code', demo.trip.join_code)
      .eq('is_demo', true);
    if (delByCodeErr) throwSupabaseError(delByCodeErr);

    const { error: tripErr } = await supabase.from('trips').upsert(
      {
        id: demo.trip.id,
        name: demo.trip.name,
        origin: demo.trip.origin,
        destination: demo.trip.destination,
        start_date: demo.trip.start_date,
        end_date: demo.trip.end_date,
        base_currency: demo.trip.base_currency,
        join_code: demo.trip.join_code,
        status: demo.trip.status,
        is_demo: true,
        version: 1,
      },
      { onConflict: 'id' }
    );
    if (tripErr) throwSupabaseError(tripErr);

    const { error: memErr } = await supabase.from('trip_members').upsert(
      demo.members.map((m) => ({
        id: m.id,
        trip_id: m.trip_id,
        display_name: m.display_name,
        role: m.role,
        status: m.status,
        joined_at: m.joined_at,
        left_at: m.left_at,
        avatar_color: m.avatar_color,
        version: 1,
      })),
      { onConflict: 'id' }
    );
    if (memErr) throwSupabaseError(memErr);

    const { error: stopErr } = await supabase.from('trip_stops').upsert(
      demo.stops.map((s) => ({
        id: s.id,
        trip_id: s.trip_id,
        order_index: s.order_index,
        name: s.name,
        stop_type: s.stop_type,
        travel_mode_from_prev: s.travel_mode_from_prev,
        arrival_at: s.arrival_at,
        departure_at: s.departure_at,
        duration_minutes: s.duration_minutes,
        notes: s.notes,
        lat: s.lat,
        lng: s.lng,
        version: 1,
      })),
      { onConflict: 'id' }
    );
    if (stopErr) throwSupabaseError(stopErr);

    for (const exp of demo.expenses) {
      const { error: expErr } = await supabase.from('expenses').upsert(
        {
          id: exp.id,
          trip_id: exp.trip_id,
          title: exp.title,
          amount_minor: exp.amount_minor,
          category: exp.category,
          expense_at: exp.expense_at,
          paid_by_member_id: exp.paid_by_member_id,
          split_type: exp.split_type,
          is_fixed_upfront: exp.is_fixed_upfront,
          admin_override_eligibility: exp.admin_override_eligibility,
          notes: exp.notes,
          created_by_member_id: exp.created_by_member_id,
          version: 1,
        },
        { onConflict: 'id' }
      );
      if (expErr) throwSupabaseError(expErr);

      const { error: splitErr } = await supabase.from('expense_splits').upsert(
        exp.splits.map((sp) => ({
          id: sp.id,
          expense_id: sp.expense_id,
          member_id: sp.member_id,
          share_minor: sp.share_minor,
          is_explicit_override: sp.is_explicit_override,
        })),
        { onConflict: 'id' }
      );
      if (splitErr) throwSupabaseError(splitErr);
    }

    return {
      ...demo,
      storage_mode: 'supabase',
    };
  })();

  try {
    return await demoSeedInFlight;
  } finally {
    demoSeedInFlight = null;
  }
}

export async function checkSupabaseHealth(): Promise<{
  storage_mode: 'supabase' | 'local';
  db_ready: boolean;
}> {
  const supabase = getServerSupabaseClient();
  if (!supabase) {
    return { storage_mode: 'local', db_ready: true };
  }
  const { error } = await supabase.from('trips').select('id').limit(1);
  if (error) throwSupabaseError(error);
  return { storage_mode: 'supabase', db_ready: true };
}

export async function listTrips(
  memberships: Record<string, string>
): Promise<{ trips: Trip[]; storage_mode: 'supabase' | 'local' }> {
  const candidateTripIds = Object.keys(memberships);
  const supabase = getServerSupabaseClient();

  if (!supabase) {
    const db = readLocalDb();
    const verifiedTripIds = new Set(
      db.members
        .filter((m) => memberships[m.trip_id] === m.id)
        .map((m) => m.trip_id)
    );
    const visible = db.trips.filter(
      (t) => t.is_demo || verifiedTripIds.has(t.id)
    );
    return {
      trips: [...visible].sort((a, b) =>
        a.is_demo === b.is_demo ? b.created_at.localeCompare(a.created_at) : a.is_demo ? -1 : 1
      ),
      storage_mode: 'local',
    };
  }

  let verifiedTripIds: string[] = [];
  if (candidateTripIds.length > 0) {
    const candidateMemberIds = Array.from(new Set(Object.values(memberships)));
    const { data: memberRows, error: mErr } = await supabase
      .from('trip_members')
      .select('id, trip_id')
      .in('trip_id', candidateTripIds)
      .in('id', candidateMemberIds);
    if (mErr) throwSupabaseError(mErr);
    verifiedTripIds = Array.from(
      new Set(
        (memberRows ?? [])
          .filter((row) => memberships[row.trip_id] === row.id)
          .map((row) => row.trip_id)
      )
    );
  }

  let query = supabase.from('trips').select('*');
  if (verifiedTripIds.length > 0) {
    query = query.or(`is_demo.eq.true,id.in.(${verifiedTripIds.join(',')})`);
  } else {
    query = query.eq('is_demo', true);
  }

  const { data, error } = await query
    .order('is_demo', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) throwSupabaseError(error);
  return { trips: (data ?? []) as Trip[], storage_mode: 'supabase' };
}

export async function getInvitePreviewByJoinCode(
  joinCode: string,
  sessionMemberId?: string | null
): Promise<InvitePreview> {
  const normalized = joinCode.trim().toUpperCase();
  const supabase = getServerSupabaseClient();

  let trip: Trip | undefined;
  if (!supabase) {
    const db = readLocalDb();
    trip = db.trips.find((t) => t.join_code.toUpperCase() === normalized);
  } else {
    const { data, error } = await supabase
      .from('trips')
      .select('*')
      .ilike('join_code', normalized)
      .maybeSingle();
    if (error) throwSupabaseError(error);
    trip = (data as Trip | null) ?? undefined;
  }

  if (!trip) {
    throw new NotFoundError(`No trip found with code "${normalized}"`);
  }

  const bundle = await fetchTripBundleUnchecked(trip.id);
  const currentMember = sessionMemberId
    ? bundle.members.find((m) => m.id === sessionMemberId) ?? null
    : null;

  return {
    trip: {
      id: bundle.trip.id,
      name: bundle.trip.name,
      origin: bundle.trip.origin,
      destination: bundle.trip.destination,
      start_date: bundle.trip.start_date,
      end_date: bundle.trip.end_date,
      base_currency: bundle.trip.base_currency,
      join_code: bundle.trip.join_code,
      status: bundle.trip.status,
      is_demo: bundle.trip.is_demo,
    },
    stop_names: bundle.stops.map((s) => s.name),
    member_count: bundle.members.length,
    current_member: currentMember,
    ...(bundle.trip.is_demo ? { demo_members: bundle.members } : {}),
  };
}

export async function getAuthorizedTripBundle(
  tripId: string,
  actorMemberId?: string | null
): Promise<{ bundle: TripBundle; demoDefaultMemberId?: string }> {
  const bundle = await fetchTripBundleUnchecked(tripId);

  if (bundle.trip.is_demo && bundle.trip.id === DEMO_TRIP_ID) {
    const matched = actorMemberId
      ? bundle.members.find((m) => m.id === actorMemberId)
      : undefined;
    const fallbackAdmin =
      matched ?? bundle.members.find((m) => m.role === 'admin') ?? bundle.members[0];
    return {
      bundle: {
        ...bundle,
        current_member_id: fallbackAdmin?.id ?? null,
      },
      demoDefaultMemberId: !matched ? fallbackAdmin?.id : undefined,
    };
  }

  if (!actorMemberId) {
    throw new UnauthorizedError('Please join this trip to view its details.');
  }

  const member = bundle.members.find((m) => m.id === actorMemberId);
  if (!member) {
    throw new ForbiddenError('You do not have access to this trip.');
  }

  return {
    bundle: {
      ...bundle,
      current_member_id: member.id,
    },
  };
}

export async function assertTripMember(
  tripId: string,
  actorMemberId?: string | null
): Promise<TripMember> {
  if (!actorMemberId) {
    throw new UnauthorizedError('Valid trip membership session required.');
  }
  const bundle = await fetchTripBundleUnchecked(tripId);
  const member = bundle.members.find((m) => m.id === actorMemberId);
  if (!member) {
    throw new ForbiddenError('You are not a member of this trip.');
  }
  return member;
}

export async function assertAdminMember(
  tripId: string,
  actorMemberId?: string | null
): Promise<TripMember> {
  const member = await assertTripMember(tripId, actorMemberId);
  if (member.role !== 'admin' || member.status !== 'active') {
    throw new ForbiddenError('Only an active Trip Admin can perform this action.');
  }
  return member;
}

export async function createTrip(input: {
  name: string;
  origin: string;
  destination: string;
  start_date: string;
  end_date: string;
  base_currency: CurrencyCode;
  creator_name: string;
  initial_travel_mode?: TravelMode;
}): Promise<{ bundle: TripBundle; creator_member: TripMember }> {
  const now = new Date().toISOString();
  const tripId = crypto.randomUUID();
  const adminId = crypto.randomUUID();
  const joinCode = generateJoinCode();
  const [originGeo, destGeo] = await Promise.all([
    resolveStopCoordinates(input.origin),
    resolveStopCoordinates(input.destination),
  ]);

  const trip: Trip = {
    id: tripId,
    name: input.name.trim(),
    origin: input.origin.trim(),
    destination: input.destination.trim(),
    start_date: input.start_date,
    end_date: input.end_date,
    base_currency: input.base_currency,
    join_code: joinCode,
    status: 'active',
    is_demo: false,
    version: 1,
    created_at: now,
    updated_at: now,
  };

  const creatorMember: TripMember = {
    id: adminId,
    trip_id: tripId,
    display_name: input.creator_name.trim(),
    role: 'admin',
    status: 'active',
    joined_at: `${input.start_date}T00:00:00.000Z`,
    left_at: null,
    avatar_color: AVATAR_COLORS[0],
    version: 1,
    created_at: now,
  };

  const stops: TripStop[] = [
    {
      id: crypto.randomUUID(),
      trip_id: tripId,
      order_index: 0,
      name: input.origin.trim(),
      stop_type: 'origin',
      travel_mode_from_prev: null,
      arrival_at: `${input.start_date}T08:00:00.000Z`,
      departure_at: `${input.start_date}T09:00:00.000Z`,
      duration_minutes: 60,
      notes: 'Trip starting point',
      lat: originGeo?.lat ?? null,
      lng: originGeo?.lng ?? null,
      version: 1,
      created_at: now,
      updated_at: now,
    },
    {
      id: crypto.randomUUID(),
      trip_id: tripId,
      order_index: 1,
      name: input.destination.trim(),
      stop_type: 'destination',
      travel_mode_from_prev: input.initial_travel_mode ?? 'car',
      arrival_at: `${input.end_date}T12:00:00.000Z`,
      departure_at: `${input.end_date}T18:00:00.000Z`,
      duration_minutes: 360,
      notes: 'Final destination',
      lat: destGeo?.lat ?? null,
      lng: destGeo?.lng ?? null,
      version: 1,
      created_at: now,
      updated_at: now,
    },
  ];

  const supabase = getServerSupabaseClient();
  if (!supabase) {
    const db = readLocalDb();
    db.trips.unshift(trip);
    db.members.push(creatorMember);
    db.stops.push(...stops);
    persistLocalDb(db);
    return {
      bundle: {
        ...(await fetchTripBundleUnchecked(tripId)),
        current_member_id: creatorMember.id,
      },
      creator_member: creatorMember,
    };
  }

  const { error: tErr } = await supabase.from('trips').insert({
    id: trip.id,
    name: trip.name,
    origin: trip.origin,
    destination: trip.destination,
    start_date: trip.start_date,
    end_date: trip.end_date,
    base_currency: trip.base_currency,
    join_code: trip.join_code,
    status: trip.status,
    is_demo: false,
    version: 1,
  });
  if (tErr) throwSupabaseError(tErr);

  const { error: mErr } = await supabase.from('trip_members').insert({
    id: creatorMember.id,
    trip_id: creatorMember.trip_id,
    display_name: creatorMember.display_name,
    role: creatorMember.role,
    status: creatorMember.status,
    joined_at: creatorMember.joined_at,
    left_at: null,
    avatar_color: creatorMember.avatar_color,
    version: 1,
  });
  if (mErr) {
    await supabase.from('trips').delete().eq('id', trip.id);
    throwSupabaseError(mErr);
  }

  const { error: sErr } = await supabase.from('trip_stops').insert(
    stops.map((s) => ({
      id: s.id,
      trip_id: s.trip_id,
      order_index: s.order_index,
      name: s.name,
      stop_type: s.stop_type,
      travel_mode_from_prev: s.travel_mode_from_prev,
      arrival_at: s.arrival_at,
      departure_at: s.departure_at,
      duration_minutes: s.duration_minutes,
      notes: s.notes,
      lat: s.lat,
      lng: s.lng,
      version: 1,
    }))
  );
  if (sErr) {
    await supabase.from('trips').delete().eq('id', trip.id);
    throwSupabaseError(sErr);
  }

  return {
    bundle: {
      ...(await fetchTripBundleUnchecked(tripId)),
      current_member_id: creatorMember.id,
    },
    creator_member: creatorMember,
  };
}

export async function updateTrip(
  tripId: string,
  input: {
    name?: string;
    status?: TripStatus;
    base_currency?: CurrencyCode;
    start_date?: string;
    end_date?: string;
    expected_version?: number;
    actor_member_id?: string | null;
  }
): Promise<Trip> {
  await assertAdminMember(tripId, input.actor_member_id);

  const now = new Date().toISOString();
  const supabase = getServerSupabaseClient();

  if (!supabase) {
    const db = readLocalDb();
    const idx = db.trips.findIndex((t) => t.id === tripId);
    if (idx === -1) throw new NotFoundError('Trip not found');
    const current = db.trips[idx];

    if (input.expected_version !== undefined && current.version !== input.expected_version) {
      throw new ConflictError('Trip settings were updated by another member.');
    }

    const nextStart = input.start_date ?? current.start_date;
    const nextEnd = input.end_date ?? current.end_date;
    if (nextEnd < nextStart) {
      throw new AppError('End date cannot be earlier than start date', 400, 'VALIDATION_ERROR');
    }

    const updated: Trip = {
      ...current,
      name: input.name?.trim() ?? current.name,
      status: input.status ?? current.status,
      base_currency: input.base_currency ?? current.base_currency,
      start_date: nextStart,
      end_date: nextEnd,
      version: current.version + 1,
      updated_at: now,
    };
    db.trips[idx] = updated;
    persistLocalDb(db);
    return updated;
  }

  const { data: current, error: fetchErr } = await supabase
    .from('trips')
    .select('*')
    .eq('id', tripId)
    .maybeSingle();
  if (fetchErr) throwSupabaseError(fetchErr);
  if (!current) throw new NotFoundError('Trip not found');

  if (input.expected_version !== undefined && current.version !== input.expected_version) {
    throw new ConflictError('Trip settings were updated by another member.');
  }

  const nextStart = input.start_date ?? current.start_date;
  const nextEnd = input.end_date ?? current.end_date;
  if (nextEnd < nextStart) {
    throw new AppError('End date cannot be earlier than start date', 400, 'VALIDATION_ERROR');
  }

  const { data: updated, error: updErr } = await supabase
    .from('trips')
    .update({
      name: input.name?.trim() ?? current.name,
      status: input.status ?? current.status,
      base_currency: input.base_currency ?? current.base_currency,
      start_date: nextStart,
      end_date: nextEnd,
      version: current.version + 1,
      updated_at: now,
    })
    .eq('id', tripId)
    .eq('version', current.version)
    .select('*')
    .maybeSingle();

  if (updErr) throwSupabaseError(updErr);
  if (!updated) throw new ConflictError('Concurrent update detected on trip.');
  return updated as Trip;
}

export async function resetDemoTrip(): Promise<TripBundle> {
  const supabase = getServerSupabaseClient();
  if (!supabase) {
    return resetDemoInLocalDb();
  }
  return resetDemoInSupabase();
}

export async function switchDemoMember(
  tripId: string,
  memberId: string
): Promise<TripMember> {
  if (tripId !== DEMO_TRIP_ID) {
    throw new ForbiddenError('Persona switching is only allowed on the demo trip.');
  }
  const bundle = await fetchTripBundleUnchecked(tripId);
  if (!bundle.trip.is_demo) {
    throw new ForbiddenError('Persona switching is only allowed on the demo trip.');
  }
  const target = bundle.members.find((m) => m.id === memberId);
  if (!target) {
    throw new NotFoundError('Demo member not found.');
  }
  return target;
}

/**
 * Public join endpoint:
 * - Always assigns `role: 'member'`.
 * - Never allows claiming another member's identity by typing their display name.
 */
export async function joinTrip(
  tripId: string,
  input: {
    display_name: string;
    joined_at?: string;
  },
  existingSessionMemberId?: string | null
): Promise<TripMember> {
  const bundle = await fetchTripBundleUnchecked(tripId);
  if (bundle.trip.status === 'closed') {
    throw new AppError('This trip is closed and no longer accepts new members.', 400, 'TRIP_CLOSED');
  }

  const name = input.display_name.trim();
  if (!name) throw new AppError('Display name is required', 400, 'VALIDATION_ERROR');

  const existingSameName = bundle.members.find(
    (m) => m.display_name.toLowerCase() === name.toLowerCase()
  );
  if (existingSameName) {
    if (existingSessionMemberId && existingSessionMemberId === existingSameName.id) {
      return existingSameName;
    }
    throw new AppError(
      `A member named "${existingSameName.display_name}" is already in this trip. Please enter a unique name.`,
      409,
      'DUPLICATE_MEMBER_NAME'
    );
  }

  const member: TripMember = {
    id: crypto.randomUUID(),
    trip_id: tripId,
    display_name: name,
    role: 'member',
    status: 'active',
    joined_at: input.joined_at ?? new Date().toISOString(),
    left_at: null,
    avatar_color: AVATAR_COLORS[bundle.members.length % AVATAR_COLORS.length],
    version: 1,
    created_at: new Date().toISOString(),
  };

  const supabase = getServerSupabaseClient();
  if (!supabase) {
    const db = readLocalDb();
    db.members.push(member);
    persistLocalDb(db);
    return member;
  }

  const { data, error } = await supabase
    .from('trip_members')
    .insert({
      id: member.id,
      trip_id: member.trip_id,
      display_name: member.display_name,
      role: 'member',
      status: member.status,
      joined_at: member.joined_at,
      left_at: null,
      avatar_color: member.avatar_color,
      version: 1,
    })
    .select('*')
    .single();

  if (error) throwSupabaseError(error);
  return data as TripMember;
}

export async function updateMember(
  tripId: string,
  memberId: string,
  input: {
    role?: MemberRole;
    status?: MemberStatus;
    joined_at?: string;
    left_at?: string | null;
    actor_member_id?: string | null;
  }
): Promise<TripMember> {
  await assertAdminMember(tripId, input.actor_member_id);

  const bundle = await fetchTripBundleUnchecked(tripId);
  if (bundle.trip.status === 'closed') {
    throw new AppError('Reopen the trip before modifying member roles or status.', 400, 'TRIP_CLOSED');
  }

  const current = bundle.members.find((m) => m.id === memberId);
  if (!current) throw new NotFoundError('Member not found');

  const nextRole = input.role ?? current.role;
  const nextStatus = input.status ?? current.status;

  if (current.role === 'admin' && (nextRole !== 'admin' || nextStatus !== 'active')) {
    const remainingActiveAdmins = bundle.members.filter(
      (m) => m.id !== memberId && m.role === 'admin' && m.status === 'active'
    );
    if (remainingActiveAdmins.length === 0) {
      throw new AppError('Trip must have at least one active Admin.', 400, 'LAST_ADMIN_REQUIRED');
    }
  }

  const nextLeftAt =
    nextStatus === 'left'
      ? input.left_at ?? current.left_at ?? new Date().toISOString()
      : nextStatus === 'active'
        ? null
        : current.left_at;

  const supabase = getServerSupabaseClient();
  if (!supabase) {
    const db = readLocalDb();
    const idx = db.members.findIndex((m) => m.id === memberId && m.trip_id === tripId);
    if (idx === -1) throw new NotFoundError('Member not found');

    const updated: TripMember = {
      ...current,
      role: nextRole,
      status: nextStatus,
      joined_at: input.joined_at ?? current.joined_at,
      left_at: nextLeftAt,
      version: current.version + 1,
    };
    db.members[idx] = updated;
    persistLocalDb(db);
    return updated;
  }

  const { data: updated, error: uErr } = await supabase
    .from('trip_members')
    .update({
      role: nextRole,
      status: nextStatus,
      joined_at: input.joined_at ?? current.joined_at,
      left_at: nextLeftAt,
      version: current.version + 1,
    })
    .eq('id', memberId)
    .eq('trip_id', tripId)
    .select('*')
    .single();

  if (uErr) throwSupabaseError(uErr);
  return updated as TripMember;
}

export async function insertStop(
  tripId: string,
  input: {
    name: string;
    insert_index: number;
    travel_mode_from_prev?: TravelMode | null;
    arrival_at?: string | null;
    departure_at?: string | null;
    duration_minutes?: number | null;
    notes?: string;
    lat?: number | null;
    lng?: number | null;
    actor_member_id?: string | null;
  }
): Promise<TripStop[]> {
  await assertTripMember(tripId, input.actor_member_id);
  const currentBundle = await fetchTripBundleUnchecked(tripId);
  if (currentBundle.trip.status === 'closed') {
    throw new AppError('Reopen the trip before modifying route stops.', 400, 'TRIP_CLOSED');
  }

  const geo =
    input.lat != null && input.lng != null
      ? { lat: input.lat, lng: input.lng }
      : await resolveStopCoordinates(input.name);
  const now = new Date().toISOString();
  const supabase = getServerSupabaseClient();

  if (!supabase) {
    const db = readLocalDb();
    const tripStops = db.stops
      .filter((s) => s.trip_id === tripId)
      .sort((a, b) => a.order_index - b.order_index);
    const otherStops = db.stops.filter((s) => s.trip_id !== tripId);

    const idx = Math.max(0, Math.min(input.insert_index, tripStops.length));
    const newStop: TripStop = {
      id: crypto.randomUUID(),
      trip_id: tripId,
      order_index: idx,
      name: input.name.trim(),
      stop_type: 'stop',
      travel_mode_from_prev: idx === 0 ? null : input.travel_mode_from_prev ?? 'car',
      arrival_at: input.arrival_at ?? null,
      departure_at: input.departure_at ?? null,
      duration_minutes: input.duration_minutes ?? null,
      notes: input.notes ?? '',
      lat: geo?.lat ?? null,
      lng: geo?.lng ?? null,
      version: 1,
      created_at: now,
      updated_at: now,
    };

    tripStops.splice(idx, 0, newStop);
    const normalized = normalizeStopsList(tripStops.map((s, i) => ({ ...s, order_index: i })));
    db.stops = [...otherStops, ...normalized];
    persistLocalDb(db);
    return normalized;
  }

  const { error } = await supabase.rpc('insert_trip_stop', {
    p_trip_id: tripId,
    p_insert_index: input.insert_index,
    p_name: input.name.trim(),
    p_travel_mode_from_prev: input.travel_mode_from_prev ?? 'car',
    p_arrival_at: input.arrival_at ?? null,
    p_departure_at: input.departure_at ?? null,
    p_duration_minutes: input.duration_minutes ?? null,
    p_notes: input.notes ?? '',
    p_lat: geo?.lat ?? null,
    p_lng: geo?.lng ?? null,
  });

  if (error) throwSupabaseError(error);
  const bundle = await fetchTripBundleUnchecked(tripId);
  return bundle.stops;
}

export async function updateStop(
  tripId: string,
  stopId: string,
  input: {
    name?: string;
    travel_mode_from_prev?: TravelMode | null;
    arrival_at?: string | null;
    departure_at?: string | null;
    duration_minutes?: number | null;
    notes?: string;
    expected_version?: number;
    actor_member_id?: string | null;
  }
): Promise<TripStop> {
  await assertTripMember(tripId, input.actor_member_id);
  const currentBundle = await fetchTripBundleUnchecked(tripId);
  if (currentBundle.trip.status === 'closed') {
    throw new AppError('Reopen the trip before modifying route stops.', 400, 'TRIP_CLOSED');
  }

  const now = new Date().toISOString();
  const geo = input.name ? await resolveStopCoordinates(input.name) : null;
  const supabase = getServerSupabaseClient();

  if (!supabase) {
    const db = readLocalDb();
    const idx = db.stops.findIndex((s) => s.id === stopId && s.trip_id === tripId);
    if (idx === -1) throw new NotFoundError('Stop not found');
    const current = db.stops[idx];

    if (input.expected_version !== undefined && current.version !== input.expected_version) {
      throw new ConflictError('This stop was edited by another member.');
    }

    const updated: TripStop = {
      ...current,
      name: input.name?.trim() ?? current.name,
      travel_mode_from_prev:
        current.order_index === 0
          ? null
          : input.travel_mode_from_prev !== undefined
            ? input.travel_mode_from_prev
            : current.travel_mode_from_prev,
      arrival_at: input.arrival_at !== undefined ? input.arrival_at : current.arrival_at,
      departure_at: input.departure_at !== undefined ? input.departure_at : current.departure_at,
      duration_minutes:
        input.duration_minutes !== undefined ? input.duration_minutes : current.duration_minutes,
      notes: input.notes !== undefined ? input.notes : current.notes,
      lat: geo ? geo.lat : current.lat,
      lng: geo ? geo.lng : current.lng,
      version: current.version + 1,
      updated_at: now,
    };
    db.stops[idx] = updated;
    persistLocalDb(db);
    return updated;
  }

  const { data: current, error: fErr } = await supabase
    .from('trip_stops')
    .select('*')
    .eq('id', stopId)
    .eq('trip_id', tripId)
    .maybeSingle();
  if (fErr) throwSupabaseError(fErr);
  if (!current) throw new NotFoundError('Stop not found');

  if (input.expected_version !== undefined && current.version !== input.expected_version) {
    throw new ConflictError('This stop was edited by another member.');
  }

  const { data: updated, error: uErr } = await supabase
    .from('trip_stops')
    .update({
      name: input.name?.trim() ?? current.name,
      travel_mode_from_prev:
        current.order_index === 0
          ? null
          : input.travel_mode_from_prev !== undefined
            ? input.travel_mode_from_prev
            : current.travel_mode_from_prev,
      arrival_at: input.arrival_at !== undefined ? input.arrival_at : current.arrival_at,
      departure_at: input.departure_at !== undefined ? input.departure_at : current.departure_at,
      duration_minutes:
        input.duration_minutes !== undefined ? input.duration_minutes : current.duration_minutes,
      notes: input.notes !== undefined ? input.notes : current.notes,
      lat: geo ? geo.lat : current.lat,
      lng: geo ? geo.lng : current.lng,
      version: current.version + 1,
      updated_at: now,
    })
    .eq('id', stopId)
    .eq('trip_id', tripId)
    .eq('version', current.version)
    .select('*')
    .maybeSingle();

  if (uErr) throwSupabaseError(uErr);
  if (!updated) throw new ConflictError('Concurrent update detected on stop.');
  return updated as TripStop;
}

export async function reorderStops(
  tripId: string,
  orderedIds: string[],
  actorMemberId?: string | null
): Promise<TripStop[]> {
  await assertTripMember(tripId, actorMemberId);
  const currentBundle = await fetchTripBundleUnchecked(tripId);
  if (currentBundle.trip.status === 'closed') {
    throw new AppError('Reopen the trip before modifying route stops.', 400, 'TRIP_CLOSED');
  }

  const tripStopIds = new Set(currentBundle.stops.map((s) => s.id));
  const uniqueOrdered = Array.from(new Set(orderedIds));
  if (
    uniqueOrdered.length !== tripStopIds.size ||
    !uniqueOrdered.every((id) => tripStopIds.has(id))
  ) {
    throw new AppError('Invalid stop list for reordering.', 400, 'VALIDATION_ERROR');
  }

  const supabase = getServerSupabaseClient();
  if (!supabase) {
    const db = readLocalDb();
    const tripStops = db.stops.filter((s) => s.trip_id === tripId);
    const otherStops = db.stops.filter((s) => s.trip_id !== tripId);
    const byId = new Map(tripStops.map((s) => [s.id, s]));

    const reordered: TripStop[] = [];
    for (const id of uniqueOrdered) {
      const s = byId.get(id);
      if (s) reordered.push({ ...s, order_index: reordered.length, version: s.version + 1 });
    }

    const normalized = normalizeStopsList(reordered);
    db.stops = [...otherStops, ...normalized];
    persistLocalDb(db);
    return normalized;
  }

  const { error } = await supabase.rpc('reorder_trip_stops', {
    p_trip_id: tripId,
    p_ordered_ids: uniqueOrdered,
  });
  if (error) throwSupabaseError(error);
  const bundle = await fetchTripBundleUnchecked(tripId);
  return bundle.stops;
}

export async function deleteStop(
  tripId: string,
  stopId: string,
  actorMemberId?: string | null
): Promise<TripStop[]> {
  await assertTripMember(tripId, actorMemberId);
  const currentBundle = await fetchTripBundleUnchecked(tripId);
  if (currentBundle.trip.status === 'closed') {
    throw new AppError('Reopen the trip before modifying route stops.', 400, 'TRIP_CLOSED');
  }
  if (!currentBundle.stops.some((s) => s.id === stopId)) {
    throw new NotFoundError('Stop not found');
  }
  if (currentBundle.stops.length <= 2) {
    throw new AppError('A route must have at least an origin and a destination.', 400);
  }

  const supabase = getServerSupabaseClient();
  if (!supabase) {
    const db = readLocalDb();
    const remaining = db.stops
      .filter((s) => s.trip_id === tripId && s.id !== stopId)
      .sort((a, b) => a.order_index - b.order_index)
      .map((s, idx) => ({ ...s, order_index: idx }));
    const normalized = normalizeStopsList(remaining);
    db.stops = [...db.stops.filter((s) => s.trip_id !== tripId), ...normalized];
    persistLocalDb(db);
    return normalized;
  }

  const { error } = await supabase.rpc('delete_trip_stop', {
    p_trip_id: tripId,
    p_stop_id: stopId,
  });
  if (error) throwSupabaseError(error);
  const bundle = await fetchTripBundleUnchecked(tripId);
  return bundle.stops;
}

async function resolveEqualParticipantIds(
  members: TripMember[],
  participantIds: string[] | undefined,
  expenseAt: string,
  paidByMemberId: string
): Promise<string[]> {
  if (participantIds && participantIds.length > 0) {
    return participantIds;
  }
  return getAutoSplitMemberIds(members, expenseAt, paidByMemberId);
}

function validateExpenseParticipantsAndEligibility(params: {
  members: TripMember[];
  actor: TripMember;
  paidByMemberId: string;
  expenseAt: string;
  splitType: SplitType;
  participantIds?: string[];
  exactShares?: Array<{ member_id: string; share_minor: number; is_explicit_override?: boolean }>;
  overrideMemberIds?: string[];
}): { overrideSet: Set<string>; hasOverride: boolean } {
  const membersById = new Map(params.members.map((m) => [m.id, m]));
  if (!membersById.has(params.paidByMemberId)) {
    throw new AppError('Payer must be a member of this trip.', 400, 'INVALID_MEMBER');
  }

  const targetIds =
    params.splitType === 'equal'
      ? params.participantIds ?? []
      : (params.exactShares ?? []).map((s) => s.member_id);

  const computedOverrideSet = new Set<string>(params.overrideMemberIds ?? []);

  for (const memberId of targetIds) {
    const member = membersById.get(memberId);
    if (!member) {
      throw new AppError('All split participants must belong to this trip.', 400, 'INVALID_MEMBER');
    }
    const elig = isMemberEligibleForExpense(member, params.expenseAt);
    if (!elig.eligible) {
      if (params.actor.role !== 'admin') {
        throw new ForbiddenError(
          'Only a Trip Admin can override late-joiner or early-leaver eligibility.'
        );
      }
      computedOverrideSet.add(memberId);
    }
  }

  for (const oid of computedOverrideSet) {
    if (!membersById.has(oid)) {
      throw new AppError('Invalid override member ID.', 400, 'INVALID_MEMBER');
    }
    if (params.actor.role !== 'admin') {
      throw new ForbiddenError('Only a Trip Admin can enable eligibility overrides.');
    }
  }

  return {
    overrideSet: computedOverrideSet,
    hasOverride: computedOverrideSet.size > 0,
  };
}

export async function createExpense(
  tripId: string,
  input: {
    title: string;
    amount_minor: number;
    category: ExpenseCategory;
    expense_at: string;
    paid_by_member_id: string;
    split_type: SplitType;
    is_fixed_upfront?: boolean;
    admin_override_eligibility?: boolean;
    participant_ids?: string[];
    exact_shares?: Array<{ member_id: string; share_minor: number; is_explicit_override?: boolean }>;
    override_member_ids?: string[];
    notes?: string;
    created_by_member_id?: string | null;
  }
): Promise<Expense> {
  const actor = await assertTripMember(tripId, input.created_by_member_id);
  const bundle = await fetchTripBundleUnchecked(tripId);
  if (bundle.trip.status === 'closed') {
    throw new AppError('Reopen the trip before adding expenses.', 400, 'TRIP_CLOSED');
  }

  const resolvedParticipants =
    input.split_type === 'equal'
      ? await resolveEqualParticipantIds(
          bundle.members,
          input.participant_ids,
          input.expense_at,
          input.paid_by_member_id
        )
      : input.participant_ids;

  if (input.admin_override_eligibility && actor.role !== 'admin') {
    throw new ForbiddenError('Only a Trip Admin can enable eligibility overrides.');
  }

  const { overrideSet, hasOverride } = validateExpenseParticipantsAndEligibility({
    members: bundle.members,
    actor,
    paidByMemberId: input.paid_by_member_id,
    expenseAt: input.expense_at,
    splitType: input.split_type,
    participantIds: resolvedParticipants,
    exactShares: input.exact_shares,
    overrideMemberIds: input.override_member_ids,
  });

  const allocations = buildSplits({
    splitType: input.split_type,
    amountMinor: input.amount_minor,
    paidByMemberId: input.paid_by_member_id,
    participantIds: resolvedParticipants,
    exactShares: input.exact_shares?.map((s) => ({
      ...s,
      is_explicit_override: overrideSet.has(s.member_id) || Boolean(s.is_explicit_override),
    })),
    overrideMemberIds: overrideSet,
  });

  const expenseId = crypto.randomUUID();
  const now = new Date().toISOString();

  const expense: Expense = {
    id: expenseId,
    trip_id: tripId,
    title: input.title.trim(),
    amount_minor: input.amount_minor,
    category: input.category,
    expense_at: input.expense_at,
    paid_by_member_id: input.paid_by_member_id,
    split_type: input.split_type,
    is_fixed_upfront: Boolean(input.is_fixed_upfront),
    admin_override_eligibility: Boolean(input.admin_override_eligibility || hasOverride),
    notes: input.notes ?? '',
    created_by_member_id: actor.id,
    version: 1,
    created_at: now,
    updated_at: now,
    splits: allocations.map((a) => ({
      id: crypto.randomUUID(),
      expense_id: expenseId,
      member_id: a.member_id,
      share_minor: a.share_minor,
      is_explicit_override: a.is_explicit_override,
    })),
  };

  const supabase = getServerSupabaseClient();
  if (!supabase) {
    const db = readLocalDb();
    db.expenses.unshift(expense);
    persistLocalDb(db);
    return expense;
  }

  const { error: eErr } = await supabase.from('expenses').insert({
    id: expense.id,
    trip_id: expense.trip_id,
    title: expense.title,
    amount_minor: expense.amount_minor,
    category: expense.category,
    expense_at: expense.expense_at,
    paid_by_member_id: expense.paid_by_member_id,
    split_type: expense.split_type,
    is_fixed_upfront: expense.is_fixed_upfront,
    admin_override_eligibility: expense.admin_override_eligibility,
    notes: expense.notes,
    created_by_member_id: expense.created_by_member_id,
    version: 1,
  });
  if (eErr) throwSupabaseError(eErr);

  const { error: sErr } = await supabase.from('expense_splits').insert(
    expense.splits.map((s) => ({
      id: s.id,
      expense_id: s.expense_id,
      member_id: s.member_id,
      share_minor: s.share_minor,
      is_explicit_override: s.is_explicit_override,
    }))
  );
  if (sErr) {
    await supabase.from('expenses').delete().eq('id', expense.id);
    throwSupabaseError(sErr);
  }

  return expense;
}

export async function updateExpense(
  tripId: string,
  expenseId: string,
  input: {
    title: string;
    amount_minor: number;
    category: ExpenseCategory;
    expense_at: string;
    paid_by_member_id: string;
    split_type: SplitType;
    is_fixed_upfront?: boolean;
    admin_override_eligibility?: boolean;
    participant_ids?: string[];
    exact_shares?: Array<{ member_id: string; share_minor: number; is_explicit_override?: boolean }>;
    override_member_ids?: string[];
    notes?: string;
    expected_version?: number;
    actor_member_id?: string | null;
  }
): Promise<Expense> {
  const actor = await assertTripMember(tripId, input.actor_member_id);
  const bundle = await fetchTripBundleUnchecked(tripId);
  if (bundle.trip.status === 'closed') {
    throw new AppError('Reopen the trip before editing expenses.', 400, 'TRIP_CLOSED');
  }

  const resolvedParticipants =
    input.split_type === 'equal'
      ? await resolveEqualParticipantIds(
          bundle.members,
          input.participant_ids,
          input.expense_at,
          input.paid_by_member_id
        )
      : input.participant_ids;

  if (input.admin_override_eligibility && actor.role !== 'admin') {
    throw new ForbiddenError('Only a Trip Admin can enable eligibility overrides.');
  }

  const { overrideSet, hasOverride } = validateExpenseParticipantsAndEligibility({
    members: bundle.members,
    actor,
    paidByMemberId: input.paid_by_member_id,
    expenseAt: input.expense_at,
    splitType: input.split_type,
    participantIds: resolvedParticipants,
    exactShares: input.exact_shares,
    overrideMemberIds: input.override_member_ids,
  });

  const now = new Date().toISOString();
  const allocations = buildSplits({
    splitType: input.split_type,
    amountMinor: input.amount_minor,
    paidByMemberId: input.paid_by_member_id,
    participantIds: resolvedParticipants,
    exactShares: input.exact_shares?.map((s) => ({
      ...s,
      is_explicit_override: overrideSet.has(s.member_id) || Boolean(s.is_explicit_override),
    })),
    overrideMemberIds: overrideSet,
  });

  const supabase = getServerSupabaseClient();
  if (!supabase) {
    const db = readLocalDb();
    const idx = db.expenses.findIndex((e) => e.id === expenseId && e.trip_id === tripId);
    if (idx === -1) throw new NotFoundError('Expense not found');
    const current = db.expenses[idx];

    if (input.expected_version !== undefined && current.version !== input.expected_version) {
      throw new ConflictError('This expense was updated by another member.');
    }

    const updated: Expense = {
      ...current,
      title: input.title.trim(),
      amount_minor: input.amount_minor,
      category: input.category,
      expense_at: input.expense_at,
      paid_by_member_id: input.paid_by_member_id,
      split_type: input.split_type,
      is_fixed_upfront: Boolean(input.is_fixed_upfront),
      admin_override_eligibility: Boolean(input.admin_override_eligibility || hasOverride),
      notes: input.notes ?? '',
      version: current.version + 1,
      updated_at: now,
      splits: allocations.map((a) => ({
        id: crypto.randomUUID(),
        expense_id: expenseId,
        member_id: a.member_id,
        share_minor: a.share_minor,
        is_explicit_override: a.is_explicit_override,
      })),
    };
    db.expenses[idx] = updated;
    persistLocalDb(db);
    return updated;
  }

  const { data: current, error: fErr } = await supabase
    .from('expenses')
    .select('*')
    .eq('id', expenseId)
    .eq('trip_id', tripId)
    .maybeSingle();
  if (fErr) throwSupabaseError(fErr);
  if (!current) throw new NotFoundError('Expense not found');

  if (input.expected_version !== undefined && current.version !== input.expected_version) {
    throw new ConflictError('This expense was updated by another member.');
  }

  const { data: updatedExp, error: uErr } = await supabase
    .from('expenses')
    .update({
      title: input.title.trim(),
      amount_minor: input.amount_minor,
      category: input.category,
      expense_at: input.expense_at,
      paid_by_member_id: input.paid_by_member_id,
      split_type: input.split_type,
      is_fixed_upfront: Boolean(input.is_fixed_upfront),
      admin_override_eligibility: Boolean(input.admin_override_eligibility || hasOverride),
      notes: input.notes ?? '',
      version: current.version + 1,
      updated_at: now,
    })
    .eq('id', expenseId)
    .eq('trip_id', tripId)
    .eq('version', current.version)
    .select('*')
    .maybeSingle();

  if (uErr) throwSupabaseError(uErr);
  if (!updatedExp) throw new ConflictError('Concurrent update detected on expense.');

  const { error: delSplitsErr } = await supabase
    .from('expense_splits')
    .delete()
    .eq('expense_id', expenseId);
  if (delSplitsErr) throwSupabaseError(delSplitsErr);

  const newSplits = allocations.map((a) => ({
    id: crypto.randomUUID(),
    expense_id: expenseId,
    member_id: a.member_id,
    share_minor: a.share_minor,
    is_explicit_override: a.is_explicit_override,
  }));

  const { error: sErr } = await supabase.from('expense_splits').insert(newSplits);
  if (sErr) throwSupabaseError(sErr);

  return {
    ...(updatedExp as Omit<Expense, 'splits'>),
    amount_minor: Number(updatedExp.amount_minor),
    splits: newSplits,
  };
}

export async function deleteExpense(
  tripId: string,
  expenseId: string,
  actorMemberId?: string | null
): Promise<void> {
  await assertTripMember(tripId, actorMemberId);
  const bundle = await fetchTripBundleUnchecked(tripId);
  if (bundle.trip.status === 'closed') {
    throw new AppError('Reopen the trip before deleting expenses.', 400, 'TRIP_CLOSED');
  }

  const supabase = getServerSupabaseClient();
  if (!supabase) {
    const db = readLocalDb();
    const before = db.expenses.length;
    db.expenses = db.expenses.filter((e) => !(e.id === expenseId && e.trip_id === tripId));
    if (db.expenses.length === before) throw new NotFoundError('Expense not found');
    persistLocalDb(db);
    return;
  }

  const { data: deleted, error } = await supabase
    .from('expenses')
    .delete()
    .eq('id', expenseId)
    .eq('trip_id', tripId)
    .select('id');
  if (error) throwSupabaseError(error);
  if (!deleted || deleted.length === 0) throw new NotFoundError('Expense not found');
}

export async function toggleSettlementPaid(
  tripId: string,
  input: {
    from_member_id: string;
    to_member_id: string;
    amount_minor: number;
    is_marked_paid: boolean;
    actor_member_id?: string | null;
  }
): Promise<SettlementPayment> {
  await assertTripMember(tripId, input.actor_member_id);
  const bundle = await fetchTripBundleUnchecked(tripId);

  if (input.from_member_id === input.to_member_id) {
    throw new AppError('Payer and recipient must be different trip members.', 400, 'VALIDATION_ERROR');
  }

  const memberIds = new Set(bundle.members.map((m) => m.id));
  if (!memberIds.has(input.from_member_id) || !memberIds.has(input.to_member_id)) {
    throw new AppError('Settlement members must belong to this trip.', 400, 'INVALID_MEMBER');
  }

  const now = input.is_marked_paid ? new Date().toISOString() : null;
  const supabase = getServerSupabaseClient();

  if (!supabase) {
    const db = readLocalDb();
    const idx = db.settlement_payments.findIndex(
      (p) =>
        p.trip_id === tripId &&
        p.from_member_id === input.from_member_id &&
        p.to_member_id === input.to_member_id
    );
    const payment: SettlementPayment = {
      id: idx >= 0 ? db.settlement_payments[idx].id : crypto.randomUUID(),
      trip_id: tripId,
      from_member_id: input.from_member_id,
      to_member_id: input.to_member_id,
      amount_minor: input.amount_minor,
      is_marked_paid: input.is_marked_paid,
      paid_at: now,
    };
    if (idx >= 0) {
      db.settlement_payments[idx] = payment;
    } else {
      db.settlement_payments.push(payment);
    }
    persistLocalDb(db);
    return payment;
  }

  const { data, error } = await supabase
    .from('settlement_payments')
    .upsert(
      {
        trip_id: tripId,
        from_member_id: input.from_member_id,
        to_member_id: input.to_member_id,
        amount_minor: input.amount_minor,
        is_marked_paid: input.is_marked_paid,
        paid_at: now,
      },
      { onConflict: 'trip_id,from_member_id,to_member_id' }
    )
    .select('*')
    .single();

  if (error) throwSupabaseError(error);
  return {
    ...(data as SettlementPayment),
    amount_minor: Number(data.amount_minor),
  };
}
