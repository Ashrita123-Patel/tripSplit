-- TripSplit PostgreSQL Schema for Supabase (Hardened Production Version)
-- Run this in the Supabase SQL Editor before running supabase/seed.sql.
-- Safe to run on both fresh databases and existing TripSplit databases.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Trips
CREATE TABLE IF NOT EXISTS public.trips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  origin text NOT NULL,
  destination text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  base_currency text NOT NULL DEFAULT 'INR',
  join_code text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
  is_demo boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Trip Members
CREATE TABLE IF NOT EXISTS public.trip_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'left')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz,
  avatar_color text NOT NULL DEFAULT '#4F46E5',
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trip_members_trip_id ON public.trip_members(trip_id);

-- 3. Multi-Stop Route
CREATE TABLE IF NOT EXISTS public.trip_stops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  order_index integer NOT NULL,
  name text NOT NULL,
  stop_type text NOT NULL DEFAULT 'stop' CHECK (stop_type IN ('origin', 'stop', 'destination')),
  travel_mode_from_prev text CHECK (
    travel_mode_from_prev IS NULL OR
    travel_mode_from_prev IN ('car', 'bus', 'train', 'flight', 'bike', 'walking')
  ),
  arrival_at timestamptz,
  departure_at timestamptz,
  duration_minutes integer,
  notes text NOT NULL DEFAULT '',
  lat double precision,
  lng double precision,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trip_stops_trip_order ON public.trip_stops(trip_id, order_index);

-- 4. Expenses (all monetary amounts stored as integer minor units, e.g. paise/cents)
CREATE TABLE IF NOT EXISTS public.expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  title text NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  category text NOT NULL CHECK (category IN ('stay', 'food', 'transport', 'activities', 'shopping', 'other')),
  expense_at timestamptz NOT NULL,
  paid_by_member_id uuid NOT NULL REFERENCES public.trip_members(id) ON DELETE RESTRICT,
  split_type text NOT NULL CHECK (split_type IN ('equal', 'exact')),
  is_fixed_upfront boolean NOT NULL DEFAULT false,
  admin_override_eligibility boolean NOT NULL DEFAULT false,
  notes text NOT NULL DEFAULT '',
  created_by_member_id uuid REFERENCES public.trip_members(id) ON DELETE SET NULL,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_expenses_trip_date ON public.expenses(trip_id, expense_at);

-- 5. Expense Splits
CREATE TABLE IF NOT EXISTS public.expense_splits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id uuid NOT NULL REFERENCES public.expenses(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.trip_members(id) ON DELETE RESTRICT,
  share_minor bigint NOT NULL CHECK (share_minor >= 0),
  is_explicit_override boolean NOT NULL DEFAULT false,
  UNIQUE (expense_id, member_id)
);

CREATE INDEX IF NOT EXISTS idx_expense_splits_expense_id ON public.expense_splits(expense_id);

-- 6. Settlement Payment Tracking
CREATE TABLE IF NOT EXISTS public.settlement_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  from_member_id uuid NOT NULL REFERENCES public.trip_members(id) ON DELETE CASCADE,
  to_member_id uuid NOT NULL REFERENCES public.trip_members(id) ON DELETE CASCADE,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  is_marked_paid boolean NOT NULL DEFAULT false,
  paid_at timestamptz,
  UNIQUE (trip_id, from_member_id, to_member_id)
);

-- Atomic RPC: Insert a stop at any index safely under row lock
CREATE OR REPLACE FUNCTION public.insert_trip_stop(
  p_trip_id uuid,
  p_insert_index integer,
  p_name text,
  p_travel_mode_from_prev text DEFAULT 'car',
  p_arrival_at timestamptz DEFAULT NULL,
  p_departure_at timestamptz DEFAULT NULL,
  p_duration_minutes integer DEFAULT NULL,
  p_notes text DEFAULT '',
  p_lat double precision DEFAULT NULL,
  p_lng double precision DEFAULT NULL
)
RETURNS public.trip_stops
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_count integer;
  v_idx integer;
  v_inserted public.trip_stops;
BEGIN
  PERFORM id FROM public.trip_stops WHERE trip_id = p_trip_id FOR UPDATE;

  SELECT COUNT(*) INTO v_count FROM public.trip_stops WHERE trip_id = p_trip_id;
  v_idx := GREATEST(0, LEAST(p_insert_index, v_count));

  UPDATE public.trip_stops
  SET order_index = order_index + 1,
      version = version + 1,
      updated_at = now()
  WHERE trip_id = p_trip_id AND order_index >= v_idx;

  INSERT INTO public.trip_stops (
    trip_id, order_index, name, stop_type, travel_mode_from_prev,
    arrival_at, departure_at, duration_minutes, notes, lat, lng
  )
  VALUES (
    p_trip_id,
    v_idx,
    p_name,
    'stop',
    CASE WHEN v_idx = 0 THEN NULL ELSE COALESCE(p_travel_mode_from_prev, 'car') END,
    p_arrival_at,
    p_departure_at,
    p_duration_minutes,
    COALESCE(p_notes, ''),
    p_lat,
    p_lng
  )
  RETURNING * INTO v_inserted;

  UPDATE public.trip_stops
  SET stop_type = CASE
        WHEN order_index = 0 THEN 'origin'
        WHEN order_index = v_count THEN 'destination'
        ELSE 'stop'
      END,
      travel_mode_from_prev = CASE
        WHEN order_index = 0 THEN NULL
        ELSE COALESCE(travel_mode_from_prev, 'car')
      END
  WHERE trip_id = p_trip_id;

  SELECT * INTO v_inserted FROM public.trip_stops WHERE id = v_inserted.id;
  RETURN v_inserted;
END;
$$;

-- Atomic RPC: Reorder all stops safely
CREATE OR REPLACE FUNCTION public.reorder_trip_stops(
  p_trip_id uuid,
  p_ordered_ids uuid[]
)
RETURNS SETOF public.trip_stops
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_total integer;
  v_i integer;
BEGIN
  PERFORM id FROM public.trip_stops WHERE trip_id = p_trip_id FOR UPDATE;
  v_total := array_length(p_ordered_ids, 1);

  IF v_total IS NULL OR v_total = 0 THEN
    RETURN;
  END IF;

  FOR v_i IN 1..v_total LOOP
    UPDATE public.trip_stops
    SET order_index = v_i - 1,
        stop_type = CASE
          WHEN v_i = 1 THEN 'origin'
          WHEN v_i = v_total THEN 'destination'
          ELSE 'stop'
        END,
        travel_mode_from_prev = CASE
          WHEN v_i = 1 THEN NULL
          ELSE COALESCE(travel_mode_from_prev, 'car')
        END,
        version = version + 1,
        updated_at = now()
    WHERE id = p_ordered_ids[v_i] AND trip_id = p_trip_id;
  END LOOP;

  RETURN QUERY
  SELECT * FROM public.trip_stops WHERE trip_id = p_trip_id ORDER BY order_index ASC;
END;
$$;

-- Atomic RPC: Delete a stop and re-index cleanly
CREATE OR REPLACE FUNCTION public.delete_trip_stop(
  p_trip_id uuid,
  p_stop_id uuid
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  PERFORM id FROM public.trip_stops WHERE trip_id = p_trip_id FOR UPDATE;

  DELETE FROM public.trip_stops WHERE id = p_stop_id AND trip_id = p_trip_id;

  WITH ordered AS (
    SELECT id, ROW_NUMBER() OVER (ORDER BY order_index ASC) - 1 AS new_idx
    FROM public.trip_stops
    WHERE trip_id = p_trip_id
  )
  UPDATE public.trip_stops s
  SET order_index = o.new_idx,
      version = s.version + 1,
      updated_at = now()
  FROM ordered o
  WHERE s.id = o.id;

  SELECT COUNT(*) INTO v_count FROM public.trip_stops WHERE trip_id = p_trip_id;

  UPDATE public.trip_stops
  SET stop_type = CASE
        WHEN order_index = 0 THEN 'origin'
        WHEN order_index = v_count - 1 THEN 'destination'
        ELSE 'stop'
      END,
      travel_mode_from_prev = CASE
        WHEN order_index = 0 THEN NULL
        ELSE COALESCE(travel_mode_from_prev, 'car')
      END
  WHERE trip_id = p_trip_id;
END;
$$;

-- Enable Row Level Security on every application table
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_stops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_splits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlement_payments ENABLE ROW LEVEL SECURITY;

-- Remove any legacy unrestricted public policies
DROP POLICY IF EXISTS trips_public_rw ON public.trips;
DROP POLICY IF EXISTS trip_members_public_rw ON public.trip_members;
DROP POLICY IF EXISTS trip_stops_public_rw ON public.trip_stops;
DROP POLICY IF EXISTS expenses_public_rw ON public.expenses;
DROP POLICY IF EXISTS expense_splits_public_rw ON public.expense_splits;
DROP POLICY IF EXISTS settlement_payments_public_rw ON public.settlement_payments;

-- Revoke direct table and RPC access from anon/authenticated/public.
-- All authenticated & authorized reads/writes happen through Next.js API routes
-- using SUPABASE_SERVICE_ROLE_KEY after verifying signed HttpOnly session tokens.
REVOKE ALL ON TABLE
  public.trips,
  public.trip_members,
  public.trip_stops,
  public.expenses,
  public.expense_splits,
  public.settlement_payments
FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE
  public.trips,
  public.trip_members,
  public.trip_stops,
  public.expenses,
  public.expense_splits,
  public.settlement_payments
TO service_role;

REVOKE ALL ON FUNCTION public.insert_trip_stop(uuid, integer, text, text, timestamptz, timestamptz, integer, text, double precision, double precision) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reorder_trip_stops(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_trip_stop(uuid, uuid) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.insert_trip_stop(uuid, integer, text, text, timestamptz, timestamptz, integer, text, double precision, double precision) TO service_role;
GRANT EXECUTE ON FUNCTION public.reorder_trip_stops(uuid, uuid[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.delete_trip_stop(uuid, uuid) TO service_role;

-- Explicit service_role-only RLS policies (defense in depth; anon/authenticated have zero policies -> denied)
DROP POLICY IF EXISTS trips_service_role_all ON public.trips;
CREATE POLICY trips_service_role_all ON public.trips FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS trip_members_service_role_all ON public.trip_members;
CREATE POLICY trip_members_service_role_all ON public.trip_members FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS trip_stops_service_role_all ON public.trip_stops;
CREATE POLICY trip_stops_service_role_all ON public.trip_stops FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS expenses_service_role_all ON public.expenses;
CREATE POLICY expenses_service_role_all ON public.expenses FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS expense_splits_service_role_all ON public.expense_splits;
CREATE POLICY expense_splits_service_role_all ON public.expense_splits FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS settlement_payments_service_role_all ON public.settlement_payments;
CREATE POLICY settlement_payments_service_role_all ON public.settlement_payments FOR ALL TO service_role USING (true) WITH CHECK (true);
