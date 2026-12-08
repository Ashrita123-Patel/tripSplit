-- Incremental migration for existing TripSplit Supabase databases
-- Drops legacy unrestricted `USING (true)` policies and locks down tables/RPCs to `service_role`.
-- For a brand new database, you can simply run `supabase/schema.sql` instead.

ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_stops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_splits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlement_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS trips_public_rw ON public.trips;
DROP POLICY IF EXISTS trip_members_public_rw ON public.trip_members;
DROP POLICY IF EXISTS trip_stops_public_rw ON public.trip_stops;
DROP POLICY IF EXISTS expenses_public_rw ON public.expenses;
DROP POLICY IF EXISTS expense_splits_public_rw ON public.expense_splits;
DROP POLICY IF EXISTS settlement_payments_public_rw ON public.settlement_payments;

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

ALTER FUNCTION public.insert_trip_stop(uuid, integer, text, text, timestamptz, timestamptz, integer, text, double precision, double precision) SET search_path = public;
ALTER FUNCTION public.reorder_trip_stops(uuid, uuid[]) SET search_path = public;
ALTER FUNCTION public.delete_trip_stop(uuid, uuid) SET search_path = public;

REVOKE ALL ON FUNCTION public.insert_trip_stop(uuid, integer, text, text, timestamptz, timestamptz, integer, text, double precision, double precision) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reorder_trip_stops(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_trip_stop(uuid, uuid) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.insert_trip_stop(uuid, integer, text, text, timestamptz, timestamptz, integer, text, double precision, double precision) TO service_role;
GRANT EXECUTE ON FUNCTION public.reorder_trip_stops(uuid, uuid[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.delete_trip_stop(uuid, uuid) TO service_role;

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
