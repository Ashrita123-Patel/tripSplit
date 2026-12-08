-- TripSplit PostgreSQL Schema for Supabase
-- Run this in the Supabase SQL Editor before running supabase/seed.sql

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Trips
CREATE TABLE IF NOT EXISTS trips (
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
CREATE TABLE IF NOT EXISTS trip_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'left')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz,
  avatar_color text NOT NULL DEFAULT '#4F46E5',
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trip_members_trip_id ON trip_members(trip_id);

-- 3. Multi-Stop Route
CREATE TABLE IF NOT EXISTS trip_stops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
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

CREATE INDEX IF NOT EXISTS idx_trip_stops_trip_order ON trip_stops(trip_id, order_index);

-- 4. Expenses (all monetary amounts stored as integer minor units, e.g. paise/cents)
CREATE TABLE IF NOT EXISTS expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  title text NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  category text NOT NULL CHECK (category IN ('stay', 'food', 'transport', 'activities', 'shopping', 'other')),
  expense_at timestamptz NOT NULL,
  paid_by_member_id uuid NOT NULL REFERENCES trip_members(id) ON DELETE RESTRICT,
  split_type text NOT NULL CHECK (split_type IN ('equal', 'exact')),
  is_fixed_upfront boolean NOT NULL DEFAULT false,
  admin_override_eligibility boolean NOT NULL DEFAULT false,
  notes text NOT NULL DEFAULT '',
  created_by_member_id uuid REFERENCES trip_members(id) ON DELETE SET NULL,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_expenses_trip_date ON expenses(trip_id, expense_at);

-- 5. Expense Splits
CREATE TABLE IF NOT EXISTS expense_splits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id uuid NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES trip_members(id) ON DELETE RESTRICT,
  share_minor bigint NOT NULL CHECK (share_minor >= 0),
  is_explicit_override boolean NOT NULL DEFAULT false,
  UNIQUE (expense_id, member_id)
);

CREATE INDEX IF NOT EXISTS idx_expense_splits_expense_id ON expense_splits(expense_id);

-- 6. Settlement Payment Tracking
CREATE TABLE IF NOT EXISTS settlement_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  from_member_id uuid NOT NULL REFERENCES trip_members(id) ON DELETE CASCADE,
  to_member_id uuid NOT NULL REFERENCES trip_members(id) ON DELETE CASCADE,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  is_marked_paid boolean NOT NULL DEFAULT false,
  paid_at timestamptz,
  UNIQUE (trip_id, from_member_id, to_member_id)
);

-- Atomic RPC: Insert a stop at any index safely under row lock
CREATE OR REPLACE FUNCTION insert_trip_stop(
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
RETURNS trip_stops
LANGUAGE plpgsql
AS $$
DECLARE
  v_count integer;
  v_idx integer;
  v_inserted trip_stops;
BEGIN
  PERFORM id FROM trip_stops WHERE trip_id = p_trip_id FOR UPDATE;

  SELECT COUNT(*) INTO v_count FROM trip_stops WHERE trip_id = p_trip_id;
  v_idx := GREATEST(0, LEAST(p_insert_index, v_count));

  UPDATE trip_stops
  SET order_index = order_index + 1,
      version = version + 1,
      updated_at = now()
  WHERE trip_id = p_trip_id AND order_index >= v_idx;

  INSERT INTO trip_stops (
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

  -- Normalize origin / stop / destination types
  UPDATE trip_stops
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

  SELECT * INTO v_inserted FROM trip_stops WHERE id = v_inserted.id;
  RETURN v_inserted;
END;
$$;

-- Atomic RPC: Reorder all stops safely
CREATE OR REPLACE FUNCTION reorder_trip_stops(
  p_trip_id uuid,
  p_ordered_ids uuid[]
)
RETURNS SETOF trip_stops
LANGUAGE plpgsql
AS $$
DECLARE
  v_total integer;
  v_i integer;
BEGIN
  PERFORM id FROM trip_stops WHERE trip_id = p_trip_id FOR UPDATE;
  v_total := array_length(p_ordered_ids, 1);

  IF v_total IS NULL OR v_total = 0 THEN
    RETURN;
  END IF;

  FOR v_i IN 1..v_total LOOP
    UPDATE trip_stops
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
  SELECT * FROM trip_stops WHERE trip_id = p_trip_id ORDER BY order_index ASC;
END;
$$;

-- Atomic RPC: Delete a stop and re-index cleanly
CREATE OR REPLACE FUNCTION delete_trip_stop(
  p_trip_id uuid,
  p_stop_id uuid
)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_count integer;
BEGIN
  PERFORM id FROM trip_stops WHERE trip_id = p_trip_id FOR UPDATE;

  DELETE FROM trip_stops WHERE id = p_stop_id AND trip_id = p_trip_id;

  WITH ordered AS (
    SELECT id, ROW_NUMBER() OVER (ORDER BY order_index ASC) - 1 AS new_idx
    FROM trip_stops
    WHERE trip_id = p_trip_id
  )
  UPDATE trip_stops s
  SET order_index = o.new_idx,
      version = s.version + 1,
      updated_at = now()
  FROM ordered o
  WHERE s.id = o.id;

  SELECT COUNT(*) INTO v_count FROM trip_stops WHERE trip_id = p_trip_id;

  UPDATE trip_stops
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

-- Enable Row Level Security with trip-scoped Realtime compatibility
-- Note: TripSplit enforces Admin vs Member authorization and invite-code scoping in Next.js API routes.
ALTER TABLE trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE trip_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE trip_stops ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE expense_splits ENABLE ROW LEVEL SECURITY;
ALTER TABLE settlement_payments ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'trips' AND policyname = 'trips_public_rw') THEN
    CREATE POLICY trips_public_rw ON trips FOR ALL USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'trip_members' AND policyname = 'trip_members_public_rw') THEN
    CREATE POLICY trip_members_public_rw ON trip_members FOR ALL USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'trip_stops' AND policyname = 'trip_stops_public_rw') THEN
    CREATE POLICY trip_stops_public_rw ON trip_stops FOR ALL USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'expenses' AND policyname = 'expenses_public_rw') THEN
    CREATE POLICY expenses_public_rw ON expenses FOR ALL USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'expense_splits' AND policyname = 'expense_splits_public_rw') THEN
    CREATE POLICY expense_splits_public_rw ON expense_splits FOR ALL USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'settlement_payments' AND policyname = 'settlement_payments_public_rw') THEN
    CREATE POLICY settlement_payments_public_rw ON settlement_payments FOR ALL USING (true) WITH CHECK (true);
  END IF;
END $$;

-- Enable Supabase Realtime publication for live collaborative updates
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE trips;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE trip_members;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE trip_stops;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE expenses;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE expense_splits;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE settlement_payments;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
