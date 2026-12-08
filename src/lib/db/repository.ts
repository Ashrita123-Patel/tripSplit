import crypto from 'node:crypto';
import type {
  CurrencyCode,
  Expense,
  ExpenseCategory,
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
import { getAutoSplitMemberIds } from '@/lib/finance/eligibility';
import { lookupCuratedCity, resolveStopCoordinates } from '@/lib/geo/stops';
import { createDemoSeedData, DEMO_TRIP_ID } from './demoSeed';
import { ConflictError, ForbiddenError, NotFoundError, AppError } from './errors';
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

async function ensureSupabaseDemoExists(): Promise<void> {
  const supabase = getServerSupabaseClient();
  if (!supabase) return;

  const { data: existing } = await supabase
    .from('trips')
    .select('id')
    .eq('id', DEMO_TRIP_ID)
    .maybeSingle();

  if (existing) return;

  await resetDemoInSupabase();
}

async function resetDemoInSupabase(): Promise<TripBundle> {
  const supabase = getServerSupabaseClient();
  if (!supabase) {
    return resetDemoInLocalDb();
  }

  const demo = createDemoSeedData();
  await supabase.from('trips').delete().eq('id', DEMO_TRIP_ID);
  await supabase.from('trips').delete().eq('join_code', demo.trip.join_code);

  const { error: tripErr } = await supabase.from('trips').insert({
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
  });
  if (tripErr) throw new AppError(`Failed to seed demo trip: ${tripErr.message}`, 500);

  const { error: memErr } = await supabase.from('trip_members').insert(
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
    }))
  );
  if (memErr) throw new AppError(`Failed to seed demo members: ${memErr.message}`, 500);

  const { error: stopErr } = await supabase.from('trip_stops').insert(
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
    }))
  );
  if (stopErr) throw new AppError(`Failed to seed demo stops: ${stopErr.message}`, 500);

  for (const exp of demo.expenses) {
    const { error: expErr } = await supabase.from('expenses').insert({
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
    });
    if (expErr) throw new AppError(`Failed to seed demo expense: ${expErr.message}`, 500);

    const { error: splitErr } = await supabase.from('expense_splits').insert(
      exp.splits.map((sp) => ({
        id: sp.id,
        expense_id: sp.expense_id,
        member_id: sp.member_id,
        share_minor: sp.share_minor,
        is_explicit_override: sp.is_explicit_override,
      }))
    );
    if (splitErr) throw new AppError(`Failed to seed demo splits: ${splitErr.message}`, 500);
  }

  return {
    ...demo,
    storage_mode: 'supabase',
  };
}

export async function listTrips(): Promise<{ trips: Trip[]; storage_mode: 'supabase' | 'local' }> {
  const supabase = getServerSupabaseClient();
  if (!supabase) {
    const db = readLocalDb();
    return {
      trips: [...db.trips].sort((a, b) => (a.is_demo === b.is_demo ? b.created_at.localeCompare(a.created_at) : a.is_demo ? -1 : 1)),
      storage_mode: 'local',
    };
  }

  await ensureSupabaseDemoExists();
  const { data, error } = await supabase
    .from('trips')
    .select('*')
    .order('is_demo', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) throw new AppError(error.message, 500);
  return { trips: (data ?? []) as Trip[], storage_mode: 'supabase' };
}

export async function getTripByJoinCode(joinCode: string): Promise<TripBundle> {
  const normalized = joinCode.trim().toUpperCase();
  const supabase = getServerSupabaseClient();

  if (!supabase) {
    const db = readLocalDb();
    const trip = db.trips.find((t) => t.join_code.toUpperCase() === normalized);
    if (!trip) throw new NotFoundError(`No trip found with code "${normalized}"`);
    return getTripBundle(trip.id);
  }

  await ensureSupabaseDemoExists();
  const { data: trip, error } = await supabase
    .from('trips')
    .select('*')
    .ilike('join_code', normalized)
    .maybeSingle();

  if (error) throw new AppError(error.message, 500);
  if (!trip) throw new NotFoundError(`No trip found with code "${normalized}"`);
  return getTripBundle((trip as Trip).id);
}

export async function getTripBundle(tripId: string): Promise<TripBundle> {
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

  if (tripId === DEMO_TRIP_ID) {
    await ensureSupabaseDemoExists();
  }

  const [tripRes, membersRes, stopsRes, expensesRes, paymentsRes] = await Promise.all([
    supabase.from('trips').select('*').eq('id', tripId).maybeSingle(),
    supabase.from('trip_members').select('*').eq('trip_id', tripId).order('joined_at', { ascending: true }),
    supabase.from('trip_stops').select('*').eq('trip_id', tripId).order('order_index', { ascending: true }),
    supabase.from('expenses').select('*').eq('trip_id', tripId).order('expense_at', { ascending: false }),
    supabase.from('settlement_payments').select('*').eq('trip_id', tripId),
  ]);

  if (tripRes.error) throw new AppError(tripRes.error.message, 500);
  if (!tripRes.data) throw new NotFoundError('Trip not found');
  if (membersRes.error) throw new AppError(membersRes.error.message, 500);
  if (stopsRes.error) throw new AppError(stopsRes.error.message, 500);
  if (expensesRes.error) throw new AppError(expensesRes.error.message, 500);
  if (paymentsRes.error) throw new AppError(paymentsRes.error.message, 500);

  const rawExpenses = (expensesRes.data ?? []) as Array<Omit<Expense, 'splits'>>;
  const expenseIds = rawExpenses.map((e) => e.id);
  let splitsByExpense = new Map<string, Expense['splits']>();

  if (expenseIds.length > 0) {
    const { data: splitsData, error: splitsErr } = await supabase
      .from('expense_splits')
      .select('*')
      .in('expense_id', expenseIds);
    if (splitsErr) throw new AppError(splitsErr.message, 500);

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
      bundle: await getTripBundle(tripId),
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
  if (tErr) throw new AppError(tErr.message, 500);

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
  if (mErr) throw new AppError(mErr.message, 500);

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
  if (sErr) throw new AppError(sErr.message, 500);

  return {
    bundle: await getTripBundle(tripId),
    creator_member: creatorMember,
  };
}

async function assertAdminMember(tripId: string, actorMemberId?: string | null): Promise<TripMember> {
  if (!actorMemberId) {
    throw new ForbiddenError('Select or sign in as a Trip Admin to perform this action.');
  }
  const bundle = await getTripBundle(tripId);
  const member = bundle.members.find((m) => m.id === actorMemberId);
  if (!member || member.role !== 'admin') {
    throw new ForbiddenError('Only a Trip Admin can perform this action.');
  }
  return member;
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
  if (input.status !== undefined || input.base_currency !== undefined || input.name !== undefined) {
    await assertAdminMember(tripId, input.actor_member_id);
  }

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

    const updated: Trip = {
      ...current,
      name: input.name?.trim() ?? current.name,
      status: input.status ?? current.status,
      base_currency: input.base_currency ?? current.base_currency,
      start_date: input.start_date ?? current.start_date,
      end_date: input.end_date ?? current.end_date,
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
  if (fetchErr) throw new AppError(fetchErr.message, 500);
  if (!current) throw new NotFoundError('Trip not found');

  if (input.expected_version !== undefined && current.version !== input.expected_version) {
    throw new ConflictError('Trip settings were updated by another member.');
  }

  const { data: updated, error: updErr } = await supabase
    .from('trips')
    .update({
      name: input.name?.trim() ?? current.name,
      status: input.status ?? current.status,
      base_currency: input.base_currency ?? current.base_currency,
      start_date: input.start_date ?? current.start_date,
      end_date: input.end_date ?? current.end_date,
      version: current.version + 1,
      updated_at: now,
    })
    .eq('id', tripId)
    .eq('version', current.version)
    .select('*')
    .maybeSingle();

  if (updErr) throw new AppError(updErr.message, 500);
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

export async function joinTrip(
  tripId: string,
  input: {
    display_name: string;
    joined_at?: string;
    role?: MemberRole;
  }
): Promise<TripMember> {
  const bundle = await getTripBundle(tripId);
  const name = input.display_name.trim();
  if (!name) throw new AppError('Display name is required', 400);

  const existingSameName = bundle.members.find(
    (m) => m.display_name.toLowerCase() === name.toLowerCase()
  );
  if (existingSameName) {
    return existingSameName;
  }

  const member: TripMember = {
    id: crypto.randomUUID(),
    trip_id: tripId,
    display_name: name,
    role: input.role ?? 'member',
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
      role: member.role,
      status: member.status,
      joined_at: member.joined_at,
      left_at: null,
      avatar_color: member.avatar_color,
      version: 1,
    })
    .select('*')
    .single();

  if (error) throw new AppError(error.message, 500);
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

  const supabase = getServerSupabaseClient();
  if (!supabase) {
    const db = readLocalDb();
    const idx = db.members.findIndex((m) => m.id === memberId && m.trip_id === tripId);
    if (idx === -1) throw new NotFoundError('Member not found');
    const current = db.members[idx];

    const nextStatus = input.status ?? current.status;
    const nextLeftAt =
      nextStatus === 'left'
        ? input.left_at ?? current.left_at ?? new Date().toISOString()
        : nextStatus === 'active'
          ? null
          : current.left_at;

    const updated: TripMember = {
      ...current,
      role: input.role ?? current.role,
      status: nextStatus,
      joined_at: input.joined_at ?? current.joined_at,
      left_at: nextLeftAt,
      version: current.version + 1,
    };
    db.members[idx] = updated;
    persistLocalDb(db);
    return updated;
  }

  const { data: current, error: fErr } = await supabase
    .from('trip_members')
    .select('*')
    .eq('id', memberId)
    .eq('trip_id', tripId)
    .maybeSingle();
  if (fErr) throw new AppError(fErr.message, 500);
  if (!current) throw new NotFoundError('Member not found');

  const nextStatus = input.status ?? current.status;
  const nextLeftAt =
    nextStatus === 'left'
      ? input.left_at ?? current.left_at ?? new Date().toISOString()
      : nextStatus === 'active'
        ? null
        : current.left_at;

  const { data: updated, error: uErr } = await supabase
    .from('trip_members')
    .update({
      role: input.role ?? current.role,
      status: nextStatus,
      joined_at: input.joined_at ?? current.joined_at,
      left_at: nextLeftAt,
      version: current.version + 1,
    })
    .eq('id', memberId)
    .eq('trip_id', tripId)
    .select('*')
    .single();

  if (uErr) throw new AppError(uErr.message, 500);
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
  }
): Promise<TripStop[]> {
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

  if (error) throw new AppError(error.message, 500);
  const bundle = await getTripBundle(tripId);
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
  }
): Promise<TripStop> {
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
  if (fErr) throw new AppError(fErr.message, 500);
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
    .eq('version', current.version)
    .select('*')
    .maybeSingle();

  if (uErr) throw new AppError(uErr.message, 500);
  if (!updated) throw new ConflictError('Concurrent update detected on stop.');
  return updated as TripStop;
}

export async function reorderStops(tripId: string, orderedIds: string[]): Promise<TripStop[]> {
  const supabase = getServerSupabaseClient();
  if (!supabase) {
    const db = readLocalDb();
    const tripStops = db.stops.filter((s) => s.trip_id === tripId);
    const otherStops = db.stops.filter((s) => s.trip_id !== tripId);
    const byId = new Map(tripStops.map((s) => [s.id, s]));

    const reordered: TripStop[] = [];
    for (const id of orderedIds) {
      const s = byId.get(id);
      if (s) reordered.push({ ...s, order_index: reordered.length, version: s.version + 1 });
    }
    // Append any stops created concurrently that weren't in the client's array
    for (const s of tripStops) {
      if (!orderedIds.includes(s.id)) {
        reordered.push({ ...s, order_index: reordered.length });
      }
    }

    const normalized = normalizeStopsList(reordered);
    db.stops = [...otherStops, ...normalized];
    persistLocalDb(db);
    return normalized;
  }

  const { error } = await supabase.rpc('reorder_trip_stops', {
    p_trip_id: tripId,
    p_ordered_ids: orderedIds,
  });
  if (error) throw new AppError(error.message, 500);
  const bundle = await getTripBundle(tripId);
  return bundle.stops;
}

export async function deleteStop(tripId: string, stopId: string): Promise<TripStop[]> {
  const supabase = getServerSupabaseClient();
  if (!supabase) {
    const db = readLocalDb();
    const remaining = db.stops
      .filter((s) => s.trip_id === tripId && s.id !== stopId)
      .sort((a, b) => a.order_index - b.order_index)
      .map((s, idx) => ({ ...s, order_index: idx }));
    if (remaining.length < 2) {
      throw new AppError('A route must have at least an origin and a destination.', 400);
    }
    const normalized = normalizeStopsList(remaining);
    db.stops = [...db.stops.filter((s) => s.trip_id !== tripId), ...normalized];
    persistLocalDb(db);
    return normalized;
  }

  const currentBundle = await getTripBundle(tripId);
  if (currentBundle.stops.length <= 2) {
    throw new AppError('A route must have at least an origin and a destination.', 400);
  }

  const { error } = await supabase.rpc('delete_trip_stop', {
    p_trip_id: tripId,
    p_stop_id: stopId,
  });
  if (error) throw new AppError(error.message, 500);
  const bundle = await getTripBundle(tripId);
  return bundle.stops;
}

async function resolveEqualParticipantIds(
  tripId: string,
  participantIds: string[] | undefined,
  expenseAt: string,
  paidByMemberId: string
): Promise<string[]> {
  if (participantIds && participantIds.length > 0) {
    return participantIds;
  }
  const bundle = await getTripBundle(tripId);
  return getAutoSplitMemberIds(bundle.members, expenseAt, paidByMemberId);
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
  if (input.admin_override_eligibility || (input.override_member_ids && input.override_member_ids.length > 0)) {
    await assertAdminMember(tripId, input.created_by_member_id);
  }

  const expenseId = crypto.randomUUID();
  const now = new Date().toISOString();
  const overrideSet = new Set(input.override_member_ids ?? []);
  const resolvedParticipants =
    input.split_type === 'equal'
      ? await resolveEqualParticipantIds(tripId, input.participant_ids, input.expense_at, input.paid_by_member_id)
      : input.participant_ids;

  const allocations = buildSplits({
    splitType: input.split_type,
    amountMinor: input.amount_minor,
    paidByMemberId: input.paid_by_member_id,
    participantIds: resolvedParticipants,
    exactShares: input.exact_shares,
    overrideMemberIds: overrideSet,
  });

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
    admin_override_eligibility: Boolean(input.admin_override_eligibility || overrideSet.size > 0),
    notes: input.notes ?? '',
    created_by_member_id: input.created_by_member_id ?? null,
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
  if (eErr) throw new AppError(eErr.message, 500);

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
    throw new AppError(sErr.message, 500);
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
  if (input.admin_override_eligibility || (input.override_member_ids && input.override_member_ids.length > 0)) {
    await assertAdminMember(tripId, input.actor_member_id);
  }

  const now = new Date().toISOString();
  const overrideSet = new Set(input.override_member_ids ?? []);
  const resolvedParticipants =
    input.split_type === 'equal'
      ? await resolveEqualParticipantIds(tripId, input.participant_ids, input.expense_at, input.paid_by_member_id)
      : input.participant_ids;

  const allocations = buildSplits({
    splitType: input.split_type,
    amountMinor: input.amount_minor,
    paidByMemberId: input.paid_by_member_id,
    participantIds: resolvedParticipants,
    exactShares: input.exact_shares,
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
      admin_override_eligibility: Boolean(input.admin_override_eligibility || overrideSet.size > 0),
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
  if (fErr) throw new AppError(fErr.message, 500);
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
      admin_override_eligibility: Boolean(input.admin_override_eligibility || overrideSet.size > 0),
      notes: input.notes ?? '',
      version: current.version + 1,
      updated_at: now,
    })
    .eq('id', expenseId)
    .eq('version', current.version)
    .select('*')
    .maybeSingle();

  if (uErr) throw new AppError(uErr.message, 500);
  if (!updatedExp) throw new ConflictError('Concurrent update detected on expense.');

  await supabase.from('expense_splits').delete().eq('expense_id', expenseId);
  const newSplits = allocations.map((a) => ({
    id: crypto.randomUUID(),
    expense_id: expenseId,
    member_id: a.member_id,
    share_minor: a.share_minor,
    is_explicit_override: a.is_explicit_override,
  }));

  const { error: sErr } = await supabase.from('expense_splits').insert(newSplits);
  if (sErr) throw new AppError(sErr.message, 500);

  return {
    ...(updatedExp as Omit<Expense, 'splits'>),
    amount_minor: Number(updatedExp.amount_minor),
    splits: newSplits,
  };
}

export async function deleteExpense(tripId: string, expenseId: string): Promise<void> {
  const supabase = getServerSupabaseClient();
  if (!supabase) {
    const db = readLocalDb();
    const before = db.expenses.length;
    db.expenses = db.expenses.filter((e) => !(e.id === expenseId && e.trip_id === tripId));
    if (db.expenses.length === before) throw new NotFoundError('Expense not found');
    persistLocalDb(db);
    return;
  }

  const { error } = await supabase
    .from('expenses')
    .delete()
    .eq('id', expenseId)
    .eq('trip_id', tripId);
  if (error) throw new AppError(error.message, 500);
}

export async function toggleSettlementPaid(
  tripId: string,
  input: {
    from_member_id: string;
    to_member_id: string;
    amount_minor: number;
    is_marked_paid: boolean;
  }
): Promise<SettlementPayment> {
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

  if (error) throw new AppError(error.message, 500);
  return {
    ...(data as SettlementPayment),
    amount_minor: Number(data.amount_minor),
  };
}
