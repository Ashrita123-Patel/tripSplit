'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowRight,
  Calendar,
  MapPin,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import type { CurrencyCode, TravelMode, Trip } from '@/types/trip';
import { CURRENCIES } from '@/lib/finance/currency';
import { DEMO_TRIP_ID } from '@/lib/db/demoSeed';
import CuteTripPoster from '@/components/ui/CuteTripPoster';

export default function HomePage() {
  const router = useRouter();
  const [trips, setTrips] = useState<Trip[]>([]);
  const [storageMode, setStorageMode] = useState<'supabase' | 'local'>('local');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Join by code
  const [joinCode, setJoinCode] = useState('');

  // Create Trip Modal
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [resettingDemo, setResettingDemo] = useState(false);

  const [tripName, setTripName] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [startDate, setStartDate] = useState('2026-12-07');
  const [endDate, setEndDate] = useState('2026-12-12');
  const [currency, setCurrency] = useState<CurrencyCode>('INR');
  const [travelMode, setTravelMode] = useState<TravelMode>('train');
  const [creatorName, setCreatorName] = useState('');

  const loadTrips = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/trips', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load trips');
      setTrips(data.trips ?? []);
      setStorageMode(data.storage_mode ?? 'local');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load trips');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/trips', { cache: 'no-store' });
        const data = await res.json();
        if (!active) return;
        if (!res.ok) throw new Error(data.error || 'Failed to load trips');
        setTrips(data.trips ?? []);
        setStorageMode(data.storage_mode ?? 'local');
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load trips');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleCreateTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const res = await fetch('/api/trips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: tripName.trim(),
          origin: origin.trim(),
          destination: destination.trim(),
          start_date: startDate,
          end_date: endDate,
          base_currency: currency,
          creator_name: creatorName.trim(),
          initial_travel_mode: travelMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create trip');

      const createdTripId = data.bundle.trip.id;
      const creatorMemberId = data.creator_member.id;
      localStorage.setItem(`tripsplit_member_${createdTripId}`, creatorMemberId);
      router.push(`/trip/${createdTripId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create trip');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = joinCode.trim().toUpperCase();
    if (!clean) return;
    router.push(`/join/${encodeURIComponent(clean)}`);
  };

  const handleResetDemo = async () => {
    setResettingDemo(true);
    setError(null);
    try {
      const res = await fetch('/api/demo/reset', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to reset demo');
      await loadTrips();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reset demo');
    } finally {
      setResettingDemo(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#DAF2F8] p-2 sm:p-4 lg:p-6">
      <div className="mx-auto max-w-6xl rounded-[28px] bg-[#1B9C99] p-2 sm:p-3 shadow-[0_24px_60px_rgba(22,30,70,0.12)]">
        <div className="rounded-[22px] bg-white px-4 py-5 sm:px-8 sm:py-7">
          {/* Top Navbar */}
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6EFF3] pb-4">
            <div className="flex items-center gap-3">
              <Image
                src="/tripsplit-logo.jpg"
                alt="TripSplit logo"
                width={44}
                height={44}
                className="h-11 w-11 rounded-full object-cover shadow-xs ring-2 ring-[#E6EFF3]"
                priority
              />
              <div>
                <div className="flex items-center gap-2.5">
                  <span className="text-2xl sm:text-[26px] font-black tracking-wide leading-none drop-shadow-[0_2px_0_rgba(210,240,247,0.9)]">
                    <span className="text-[#161E46]">Trip</span>
                    <span className="text-[#1B9C99] underline decoration-[#FBE067] decoration-[3.5px] underline-offset-4">
                      Split
                    </span>
                  </span>
                  <span className="hidden rounded-full bg-[#DFF4F2] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#15827F] sm:inline-block">
                    {storageMode === 'supabase' ? 'Supabase Live Sync' : 'Local Demo Store'}
                  </span>
                </div>
                <p className="mt-1 text-xs font-medium text-[#6D7593]">
                  Collaborative multi-stop planner & deterministic expense splitter
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1B9C99] px-5 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-[#15827F]"
            >
              <Plus className="h-4 w-4" />
              New Trip
            </button>
          </header>

          <main className="mt-6 space-y-8">
            {/* Cute Split Landing Hero */}
            <section className="relative overflow-hidden rounded-3xl border border-[#D9ECF2] bg-gradient-to-br from-[#EFFAF9] via-[#FFFFFF] to-[#F2F9FB] p-6 sm:p-9 shadow-[0_10px_30px_rgba(22,30,70,0.04)]">
              {/* Soft decorative circles */}
              <div className="pointer-events-none absolute -left-10 -top-10 h-40 w-40 rounded-full bg-[#D2F0F7]/50" />
              <div className="pointer-events-none absolute right-6 bottom-6 h-24 w-24 rounded-full bg-[#F6BBC6]/35" />

              <div className="relative grid items-center gap-8 lg:grid-cols-12">
                {/* Left Landing Copy + CTAs */}
                <div className="lg:col-span-7 space-y-5">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#DFF4F2] px-3.5 py-1.5 text-xs font-bold text-[#15827F]">
                    <Sparkles className="h-3.5 w-3.5 text-[#1B9C99]" />
                    Cute Trips · Fair Splits · Happy Memories
                  </span>

                  <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-[#161E46] sm:text-4xl lg:text-[42px]">
                    Let&apos;s plan a{' '}
                    <span className="inline-block rounded-2xl bg-[#FBE067] px-3 py-0.5 text-[#161E46]">
                      trip
                    </span>{' '}
                    together, without money stress.
                  </h1>

                  <p className="max-w-xl text-sm sm:text-base leading-relaxed text-[#6D7593]">
                    Map out every stop with your favorite travel modes, welcome friends who join mid-trip without charging them for earlier days, and settle every rupee cleanly in one tap.
                  </p>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <Link
                      href={`/trip/${DEMO_TRIP_ID}`}
                      className="inline-flex items-center gap-2 rounded-full bg-[#FBE067] px-6 py-3 text-sm font-extrabold text-[#161E46] shadow-sm transition hover:bg-[#F5D342]"
                    >
                      Open Pre-Filled Demo Trip
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => setShowCreate(true)}
                      className="inline-flex items-center gap-2 rounded-full bg-[#1B9C99] px-5 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-[#15827F]"
                    >
                      <Plus className="h-4 w-4" />
                      Plan a New Trip
                    </button>
                    <button
                      type="button"
                      onClick={handleResetDemo}
                      disabled={resettingDemo}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#D9E7ED] bg-white px-4 py-3 text-xs font-bold text-[#6D7593] transition hover:bg-[#F5FAFC] hover:text-[#161E46] disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5 text-[#1B9C99]" />
                      {resettingDemo ? 'Resetting…' : 'Reset Demo'}
                    </button>
                  </div>

                  {/* Join by Code Pill */}
                  <form
                    onSubmit={handleJoinSubmit}
                    className="flex max-w-md items-center gap-2 rounded-full border border-[#D9ECF2] bg-white p-1.5 shadow-2xs"
                  >
                    <input
                      type="text"
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      placeholder="Have an invite code? (e.g. RAJ2026)"
                      className="w-full bg-transparent px-3.5 text-sm font-mono uppercase text-[#161E46] placeholder:font-sans placeholder:normal-case placeholder:text-[#6D7593] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="shrink-0 rounded-full bg-[#1B9C99] px-5 py-2 text-xs font-bold text-white transition hover:bg-[#15827F]"
                    >
                      Join Trip
                    </button>
                  </form>
                </div>

                {/* Right Illustrated Cute Poster Card */}
                <div className="lg:col-span-5 flex justify-center">
                  <CuteTripPoster />
                </div>
              </div>
            </section>

            {/* Cute 3-Card Highlight Strip */}
            <section className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-[#B4E5E2] bg-[#EFFAF9] p-4">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1B9C99] text-white">
                  <MapPin className="h-4 w-4" />
                </div>
                <h2 className="mt-3 text-sm font-extrabold text-[#161E46]">Multi-Stop Journeys</h2>
                <p className="mt-1 text-xs leading-relaxed text-[#6D7593]">
                  Insert stops anywhere and pick car, train, bus, flight, bike, or walking for every leg.
                </p>
              </div>

              <div className="rounded-2xl border border-[#F6DF78] bg-[#FEF9E2] p-4">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FBE067] text-[#161E46]">
                  <Users className="h-4 w-4" />
                </div>
                <h2 className="mt-3 text-sm font-extrabold text-[#161E46]">Late-Joiner Friendly</h2>
                <p className="mt-1 text-xs leading-relaxed text-[#6D7593]">
                  Friends joining mid-trip are automatically skipped on earlier expenses unless Admin overrides.
                </p>
              </div>

              <div className="rounded-2xl border border-[#F6BBC6] bg-[#FFF5F7] p-4">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F6BBC6] text-[#161E46]">
                  <Wallet className="h-4 w-4" />
                </div>
                <h2 className="mt-3 text-sm font-extrabold text-[#161E46]">Sweet & Simple Settle</h2>
                <p className="mt-1 text-xs leading-relaxed text-[#6D7593]">
                  Exact integer splits with circular-debt simplification and live running balances.
                </p>
              </div>
            </section>

            {error && (
              <div className="mt-6 rounded-2xl border border-[#F6BBC6] bg-[#FFF2F5] px-4 py-3 text-sm font-medium text-[#A83857]">
                {error}
              </div>
            )}

            {/* Trips Directory */}
            <section className="mt-8">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-extrabold text-[#161E46]">Your Collaborative Trips</h2>
                  <p className="text-sm text-[#6D7593]">
                    Open the Rajasthan demo trip or jump into any trip you created or joined.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadTrips}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#E6EFF3] bg-[#F5FAFC] px-4 py-2 text-xs font-bold text-[#161E46] hover:bg-[#D2F0F7]"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-[#1B9C99]" />
                  Refresh
                </button>
              </div>

              {loading ? (
                <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {[1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="h-44 animate-pulse rounded-2xl border border-[#E6EFF3] bg-[#F5FAFC] p-5"
                    />
                  ))}
                </div>
              ) : trips.length === 0 ? (
                <div className="mt-4 rounded-2xl border border-dashed border-[#CBE4EC] bg-[#F5FAFC] p-10 text-center">
                  <Users className="mx-auto h-10 w-10 text-[#89BECA]" />
                  <p className="mt-2 text-sm font-bold text-[#161E46]">No trips found</p>
                  <p className="mt-1 text-xs text-[#6D7593]">Create a new trip or reset the demo trip above.</p>
                </div>
              ) : (
                <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {trips.map((t) => (
                    <Link
                      key={t.id}
                      href={`/trip/${t.id}`}
                      className="group flex flex-col justify-between rounded-2xl border border-[#E6EFF3] bg-white p-5 shadow-[0_6px_24px_rgba(22,30,70,0.04)] transition hover:-translate-y-0.5 hover:border-[#1B9C99] hover:shadow-[0_14px_30px_rgba(27,156,153,0.12)]"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`rounded-full px-3 py-0.5 text-[11px] font-bold uppercase ${
                              t.is_demo
                                ? 'bg-[#DFF4F2] text-[#15827F]'
                                : t.status === 'closed'
                                  ? 'bg-[#FEF5CC] text-[#8E6A06]'
                                  : 'bg-[#DDF3F8] text-[#146B84]'
                            }`}
                          >
                            {t.is_demo ? 'Demo Scenario' : t.status}
                          </span>
                          <span className="font-mono text-xs font-bold text-[#6D7593]">
                            Code: {t.join_code}
                          </span>
                        </div>

                        <h3 className="mt-3 text-lg font-extrabold text-[#161E46] group-hover:text-[#1B9C99]">
                          {t.name}
                        </h3>
                        <p className="mt-1 text-sm font-medium text-[#6D7593]">
                          {t.origin} → {t.destination}
                        </p>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-[#E6EFF3] pt-3 text-xs text-[#6D7593]">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5 text-[#1B9C99]" />
                          {t.start_date} → {t.end_date}
                        </span>
                        <span className="rounded-full bg-[#F2F9FB] px-2.5 py-0.5 font-mono font-bold text-[#161E46]">
                          {t.base_currency}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </main>
        </div>
      </div>

      {/* Create Trip Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#161E46]/45 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-3xl border border-[#E6EFF3] bg-white p-6 shadow-2xl">
            <h2 className="text-xl font-extrabold text-[#161E46]">Create a Collaborative Trip</h2>
            <p className="mt-1 text-xs text-[#6D7593]">
              You will be the Trip Admin and receive a shareable invite link & join code.
            </p>

            <form onSubmit={handleCreateTrip} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-[#6D7593]">
                  Your Name (Trip Admin) *
                </label>
                <input
                  type="text"
                  required
                  value={creatorName}
                  onChange={(e) => setCreatorName(e.target.value)}
                  placeholder="e.g., Aman"
                  className="mt-1 w-full rounded-xl border border-[#D9E7ED] px-3 py-2 text-sm text-[#161E46] focus:border-[#1B9C99] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-[#6D7593]">
                  Trip Name *
                </label>
                <input
                  type="text"
                  required
                  value={tripName}
                  onChange={(e) => setTripName(e.target.value)}
                  placeholder="e.g., Goa New Year Roadtrip"
                  className="mt-1 w-full rounded-xl border border-[#D9E7ED] px-3 py-2 text-sm text-[#161E46] focus:border-[#1B9C99] focus:outline-none"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wide text-[#6D7593]">
                    Origin *
                  </label>
                  <input
                    type="text"
                    required
                    value={origin}
                    onChange={(e) => setOrigin(e.target.value)}
                    placeholder="e.g., Mumbai"
                    className="mt-1 w-full rounded-xl border border-[#D9E7ED] px-3 py-2 text-sm text-[#161E46] focus:border-[#1B9C99] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wide text-[#6D7593]">
                    Destination *
                  </label>
                  <input
                    type="text"
                    required
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    placeholder="e.g., Goa"
                    className="mt-1 w-full rounded-xl border border-[#D9E7ED] px-3 py-2 text-sm text-[#161E46] focus:border-[#1B9C99] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wide text-[#6D7593]">
                    Start Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#D9E7ED] px-3 py-2 text-sm text-[#161E46] focus:border-[#1B9C99] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wide text-[#6D7593]">
                    End Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#D9E7ED] px-3 py-2 text-sm text-[#161E46] focus:border-[#1B9C99] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wide text-[#6D7593]">
                    Base Currency
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                    className="mt-1 w-full rounded-xl border border-[#D9E7ED] bg-white px-3 py-2 text-sm text-[#161E46] focus:border-[#1B9C99] focus:outline-none"
                  >
                    {Object.values(CURRENCIES).map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wide text-[#6D7593]">
                    Initial Travel Mode
                  </label>
                  <select
                    value={travelMode}
                    onChange={(e) => setTravelMode(e.target.value as TravelMode)}
                    className="mt-1 w-full rounded-xl border border-[#D9E7ED] bg-white px-3 py-2 text-sm text-[#161E46] focus:border-[#1B9C99] focus:outline-none"
                  >
                    <option value="car">Car / Cab</option>
                    <option value="train">Train</option>
                    <option value="bus">Bus</option>
                    <option value="flight">Flight</option>
                    <option value="bike">Bike / 2-Wheeler</option>
                    <option value="walking">Walking</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-full border border-[#D9E7ED] px-4 py-2 text-sm font-semibold text-[#6D7593] hover:bg-[#F5FAFC]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-full bg-[#1B9C99] px-5 py-2 text-sm font-bold text-white hover:bg-[#15827F] disabled:opacity-50"
                >
                  {creating ? 'Creating…' : 'Create Trip'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
