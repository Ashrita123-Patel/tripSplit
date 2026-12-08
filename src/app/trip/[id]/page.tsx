'use client';

import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Check,
  Copy,
  Lock,
  Map as MapIcon,
  Radio,
  Receipt,
  RefreshCw,
  Route,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { TripBundle, TripMember } from '@/types/trip';
import { getBrowserSupabaseClient } from '@/lib/supabase/client';
import { formatMinorCurrency } from '@/lib/finance/currency';
import { computeMemberBalances } from '@/lib/finance/settlement';
import { estimateLegSummary } from '@/lib/geo/stops';
import RoutePlanner from '@/components/route/RoutePlanner';
import { TRAVEL_MODE_META, TravelModeIcon } from '@/components/ui/TravelModeBadge';

const RouteMap = dynamic(() => import('@/components/route/RouteMap'), {
  ssr: false,
  loading: () => (
    <div className="h-[380px] w-full animate-pulse rounded-2xl border border-[#E6EFF3] bg-[#F2F9FB]" />
  ),
});

const ExpensesPanel = dynamic(() => import('@/components/expenses/ExpensesPanel'), {
  loading: () => (
    <div className="h-72 w-full animate-pulse rounded-2xl border border-[#E6EFF3] bg-[#F2F9FB]" />
  ),
});

const MembersPanel = dynamic(() => import('@/components/members/MembersPanel'), {
  loading: () => (
    <div className="h-72 w-full animate-pulse rounded-2xl border border-[#E6EFF3] bg-[#F2F9FB]" />
  ),
});

const SettlementDashboard = dynamic(() => import('@/components/analytics/SettlementDashboard'), {
  loading: () => (
    <div className="h-72 w-full animate-pulse rounded-2xl border border-[#E6EFF3] bg-[#F2F9FB]" />
  ),
});

type TabKey = 'route' | 'map' | 'expenses' | 'members' | 'settlement';

export default function TripWorkspacePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  const [bundle, setBundle] = useState<TripBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('route');
  const [focusedStopId, setFocusedStopId] = useState<string | null>(null);
  const [realtimeLive, setRealtimeLive] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [switchingPersona, setSwitchingPersona] = useState(false);

  const channelRef = useRef<RealtimeChannel | null>(null);

  const fetchBundle = useCallback(
    async (silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        const res = await fetch(`/api/trips/${id}`, { cache: 'no-store' });
        const data = (await res.json()) as TripBundle & { error?: string };
        if (res.status === 401 || res.status === 403) {
          setAuthRequired(true);
          setBundle(null);
          setErrorBanner(data.error || 'Please join this trip first.');
          return;
        }
        if (!res.ok) throw new Error(data.error || 'Failed to load trip');
        setAuthRequired(false);
        setBundle(data);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Unable to load trip');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [id]
  );

  const refreshAndBroadcast = useCallback(async () => {
    await fetchBundle(true);
    if (channelRef.current) {
      await channelRef.current.send({
        type: 'broadcast',
        event: 'trip-updated',
        payload: { at: Date.now() },
      });
    }
  }, [fetchBundle]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/trips/${id}`, { cache: 'no-store' });
        const data = (await res.json()) as TripBundle & { error?: string };
        if (!active) return;
        if (res.status === 401 || res.status === 403) {
          setAuthRequired(true);
          setErrorBanner(data.error || 'Please join this trip first.');
          return;
        }
        if (!res.ok) throw new Error(data.error || 'Failed to load trip');
        setAuthRequired(false);
        setBundle(data);
      } catch (err) {
        if (!active) return;
        setErrorBanner(err instanceof Error ? err.message : 'Unable to load trip');
      } finally {
        if (active) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [id]);

  // Privacy-safe live sync: Supabase Realtime Broadcast (no raw DB rows exposed to anon) + polling fallback
  useEffect(() => {
    const supabase = getBrowserSupabaseClient();
    if (supabase && bundle?.storage_mode === 'supabase') {
      const channel = supabase
        .channel(`trip-sync-${id}`)
        .on('broadcast', { event: 'trip-updated' }, () => {
          fetchBundle(true);
        })
        .subscribe((status) => {
          setRealtimeLive(status === 'SUBSCRIBED');
        });
      channelRef.current = channel;

      const interval = setInterval(() => {
        fetchBundle(true);
      }, 15000);

      return () => {
        channelRef.current = null;
        supabase.removeChannel(channel);
        clearInterval(interval);
      };
    }

    const interval = setInterval(() => {
      fetchBundle(true);
    }, 10000);
    return () => clearInterval(interval);
  }, [id, bundle?.storage_mode, fetchBundle]);

  const currentMember: TripMember | null = useMemo(() => {
    if (!bundle) return null;
    if (bundle.current_member_id) {
      const verified = bundle.members.find((m) => m.id === bundle.current_member_id);
      if (verified) return verified;
    }
    return bundle.members[0] ?? null;
  }, [bundle]);

  const handleDemoActAs = async (memberId: string) => {
    if (!bundle?.trip.is_demo) return;
    setSwitchingPersona(true);
    try {
      const res = await fetch('/api/demo/act-as', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trip_id: bundle.trip.id, member_id: memberId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not switch demo persona');
      await fetchBundle(true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not switch demo persona');
    } finally {
      setSwitchingPersona(false);
    }
  };

  const handleFocusStopOnMap = useCallback((stopId: string) => {
    setFocusedStopId(stopId);
    setActiveTab('map');
  }, []);

  const handleCopyCode = async () => {
    if (!bundle) return;
    try {
      await navigator.clipboard.writeText(bundle.trip.join_code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1500);
    } catch {
      // ignore
    }
  };

  const runningBalances = useMemo(() => {
    if (!bundle) return [];
    return computeMemberBalances(bundle.members, bundle.expenses, bundle.settlement_payments);
  }, [bundle]);

  const currentMemberBalance = useMemo(() => {
    if (!currentMember) return null;
    return runningBalances.find((b) => b.member_id === currentMember.id) ?? null;
  }, [runningBalances, currentMember]);

  const allSettled = useMemo(
    () =>
      runningBalances.length > 0 &&
      runningBalances.every((b) => b.net_balance_minor === 0),
    [runningBalances]
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-[#DAF2F8] p-3 sm:p-6">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 rounded-[28px] bg-[#1B9C99] p-3 shadow-[0_24px_60px_rgba(22,30,70,0.12)] md:flex-row">
          <div className="hidden w-56 shrink-0 flex-col gap-3 p-4 md:flex">
            <div className="h-9 w-32 animate-pulse rounded-xl bg-white/20" />
            <div className="mt-4 space-y-2.5">
              <div className="h-10 animate-pulse rounded-l-full bg-white/25" />
              <div className="h-10 animate-pulse rounded-l-full bg-white/15" />
              <div className="h-10 animate-pulse rounded-l-full bg-white/15" />
            </div>
          </div>
          <div className="flex-1 rounded-[24px] bg-white p-6 space-y-4 min-h-[75vh]">
            <div className="h-16 animate-pulse rounded-2xl bg-[#F2F9FB]" />
            <div className="h-40 animate-pulse rounded-2xl bg-[#F2F9FB]" />
            <div className="h-64 animate-pulse rounded-2xl bg-[#F2F9FB]" />
          </div>
        </div>
      </div>
    );
  }

  if (!bundle) {
    return (
      <div className="min-h-screen bg-[#DAF2F8] flex items-center justify-center p-6">
        <div className="max-w-md rounded-3xl border border-[#E6EFF3] bg-white p-7 text-center shadow-[0_20px_50px_rgba(22,30,70,0.1)]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FEF5CC] text-[#8E6A06]">
            <Lock className="h-6 w-6" />
          </div>
          <p className="mt-3 text-lg font-extrabold text-[#161E46]">
            {authRequired ? 'Trip Membership Required' : 'Trip Not Found'}
          </p>
          <p className="mt-1.5 text-xs text-[#6D7593]">
            {errorBanner ?? 'Join with an invite link or code to access this trip.'}
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-[#1B9C99] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#15827F]"
          >
            <ArrowLeft className="h-4 w-4" /> Back Home
          </Link>
        </div>
      </div>
    );
  }

  const { trip, members, stops, expenses, settlement_payments } = bundle;
  const isClosed = trip.status === 'closed';

  const tabs: Array<{ key: TabKey; label: string; icon: React.ReactNode; badge?: number }> = [
    { key: 'route', label: 'Route', icon: <Route className="h-4 w-4" />, badge: stops.length },
    { key: 'map', label: 'Map', icon: <MapIcon className="h-4 w-4" /> },
    { key: 'expenses', label: 'Expenses', icon: <Receipt className="h-4 w-4" />, badge: expenses.length },
    { key: 'members', label: 'Balances', icon: <Users className="h-4 w-4" />, badge: members.length },
    { key: 'settlement', label: 'Settle', icon: <BarChart3 className="h-4 w-4" /> },
  ];

  const totalSpendMinor = expenses.reduce((sum, e) => sum + e.amount_minor, 0);

  return (
    <div className="min-h-screen bg-[#DAF2F8] p-2 sm:p-4 lg:p-6 pb-20 md:pb-6">
      <div className="mx-auto flex max-w-7xl flex-col rounded-[28px] bg-[#1B9C99] p-2 sm:p-3 shadow-[0_24px_60px_rgba(22,30,70,0.12)] md:flex-row">
        {/* Left Teal Sidebar (Desktop) */}
        <aside className="hidden w-60 shrink-0 flex-col justify-between py-5 pl-3 pr-0 text-white md:flex">
          <div>
            <Link
              href="/"
              className="group flex items-center gap-2.5 px-3 py-1.5 rounded-2xl transition hover:bg-white/10"
              title="Back to All Trips"
            >
              <Image
                src="/tripsplit-logo.jpg"
                alt="TripSplit logo"
                width={40}
                height={40}
                className="h-10 w-10 rounded-full object-cover shadow-xs ring-2 ring-white/30"
                priority
              />
              <div>
                <span className="block text-xl font-black tracking-wide leading-none drop-shadow-[0_1px_2px_rgba(22,30,70,0.2)]">
                  <span className="text-white">Trip</span>
                  <span className="text-[#FBE067]">Split</span>
                </span>
                <span className="mt-1 block text-[11px] font-semibold text-white/80 group-hover:text-white">
                  ← All Trips
                </span>
              </div>
            </Link>

            <nav className="mt-7 space-y-1.5">
              {tabs.map((tab) => {
                const active = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveTab(tab.key)}
                    className={`relative flex w-full items-center justify-between rounded-l-full px-4 py-3 text-sm font-bold transition ${
                      active
                        ? 'bg-white text-[#161E46] shadow-xs'
                        : 'text-white/85 hover:bg-white/12 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <span className={active ? 'text-[#1B9C99]' : 'text-white/90'}>
                        {tab.icon}
                      </span>
                      <span>{tab.label}</span>
                    </span>
                    {tab.badge !== undefined && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                          active
                            ? 'bg-[#DFF4F2] text-[#15827F]'
                            : 'bg-white/15 text-white'
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="mr-3 mt-6 rounded-2xl bg-[#36AFA9]/75 p-4 text-white border border-white/15">
            <div className="flex items-center justify-between">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#F6BBC6] text-[#161E46]">
                <Sparkles className="h-4 w-4" />
              </span>
              <span className="rounded-full bg-white/20 px-2.5 py-0.5 font-mono text-[11px] font-bold">
                {trip.join_code}
              </span>
            </div>
            <p className="mt-3 text-xs font-medium text-white/85">Total Trip Spend</p>
            <p className="mt-0.5 font-mono text-lg font-extrabold text-white tabular-nums">
              {formatMinorCurrency(totalSpendMinor, trip.base_currency)}
            </p>
            <button
              type="button"
              onClick={() => setActiveTab(activeTab === 'settlement' ? 'expenses' : 'settlement')}
              className="mt-3 w-full rounded-full bg-[#FBE067] px-3 py-2 text-xs font-extrabold text-[#161E46] shadow-xs transition hover:bg-[#F6D347]"
            >
              {activeTab === 'settlement' ? 'View Expenses' : 'Settle & Analytics'}
            </button>
          </div>
        </aside>

        {/* Main White Workspace Card */}
        <div className="flex-1 rounded-[22px] bg-white px-4 py-5 sm:px-7 sm:py-6 min-h-[calc(100vh-3rem)]">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6EFF3] pb-4">
            <div className="flex items-center gap-3">
              <Link
                href="/"
                className="rounded-full border border-[#E6EFF3] bg-[#F5FAFC] p-2 text-[#161E46] hover:bg-[#D2F0F7] md:hidden"
                title="All Trips"
              >
                <ArrowLeft className="h-4 w-4" />
              </Link>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#161E46]">
                    {trip.name}
                  </h1>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                      isClosed
                        ? 'bg-[#DFF4F2] text-[#15827F]'
                        : 'bg-[#FEF5CC] text-[#8E6A06]'
                    }`}
                  >
                    {trip.status}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex items-center gap-1 rounded-full bg-[#F2F9FB] border border-[#D9ECF2] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#161E46] hover:bg-[#D2F0F7]"
                    title="Copy join code"
                  >
                    {copiedCode ? <Check className="h-3 w-3 text-[#1B9C99]" /> : <Copy className="h-3 w-3 text-[#6D7593]" />}
                    {trip.join_code}
                  </button>
                </div>
                <p className="mt-0.5 flex flex-wrap items-center gap-1 text-xs font-medium text-[#6D7593]">
                  {stops.map((s, i) => (
                    <span key={s.id} className="inline-flex items-center gap-1">
                      {i > 0 && <span aria-hidden="true">→</span>}
                      <button
                        type="button"
                        onClick={() => handleFocusStopOnMap(s.id)}
                        className="hover:text-[#1B9C99] hover:underline underline-offset-2 transition cursor-pointer"
                        title={`Show ${s.name} on map`}
                      >
                        {s.name}
                      </button>
                    </span>
                  ))}
                  <span>
                    · {trip.start_date} to {trip.end_date}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Verified Session Identity (Dropdown only on Demo Trip; fixed verified pill on real trips) */}
              <div className="flex items-center gap-2 rounded-full border border-[#E6EFF3] bg-[#F5FAFC] px-3 py-1.5 text-xs">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: currentMember?.avatar_color ?? '#1B9C99' }}
                />
                {trip.is_demo ? (
                  <>
                    <span className="text-[#6D7593] hidden sm:inline">Demo as:</span>
                    <select
                      aria-label="Acting as demo member"
                      disabled={switchingPersona}
                      value={currentMember?.id ?? ''}
                      onChange={(e) => handleDemoActAs(e.target.value)}
                      className="bg-transparent font-bold text-[#161E46] outline-none cursor-pointer disabled:opacity-50"
                    >
                      {members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.display_name} ({m.role === 'admin' ? 'Admin' : 'Member'})
                        </option>
                      ))}
                    </select>
                  </>
                ) : (
                  <span className="font-bold text-[#161E46]">
                    {currentMember?.display_name}{' '}
                    <span className="font-semibold text-[#6D7593]">
                      ({currentMember?.role === 'admin' ? 'Admin' : 'Member'})
                    </span>
                  </span>
                )}
                {currentMemberBalance && (
                  <span
                    className={`ml-0.5 rounded-full px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                      currentMemberBalance.net_balance_minor >= 0
                        ? 'bg-[#DFF4F2] text-[#15827F]'
                        : 'bg-[#FCE8EE] text-[#B92D53]'
                    }`}
                  >
                    {formatMinorCurrency(currentMemberBalance.net_balance_minor, trip.base_currency, {
                      showSign: true,
                    })}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => fetchBundle(false)}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E6EFF3] bg-white px-3 py-1.5 text-xs font-semibold text-[#161E46] hover:bg-[#F2F9FB]"
                title="Sync latest changes"
              >
                <RefreshCw className={`h-3.5 w-3.5 text-[#1B9C99] ${refreshing ? 'animate-spin' : ''}`} />
                <span className="hidden md:inline">Sync</span>
              </button>

              <span
                className="hidden lg:inline-flex items-center gap-1.5 rounded-full bg-[#F2F9FB] px-3 py-1.5 text-[11px] font-semibold text-[#6D7593]"
                title={realtimeLive ? 'Supabase Realtime Connected' : 'Auto-sync active'}
              >
                <Radio className="h-3 w-3 text-[#1B9C99]" />
                {realtimeLive ? 'Live' : bundle.storage_mode === 'local' ? 'Local Sync' : 'Synced'}
              </span>
            </div>
          </header>

          {errorBanner && (
            <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-[#F6BBC6] bg-[#FFF2F5] px-4 py-3 text-sm font-medium text-[#A83857]">
              <span className="inline-flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {errorBanner}
              </span>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="rounded-lg p-1 hover:bg-[#FCE8EE]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <main className="mt-5">
            {activeTab === 'route' && (
              <RoutePlanner
                tripId={trip.id}
                stops={stops}
                isClosed={isClosed}
                onRefresh={refreshAndBroadcast}
                onError={(msg) => setErrorBanner(msg)}
                onViewStopOnMap={handleFocusStopOnMap}
              />
            )}

            {activeTab === 'map' && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-lg font-extrabold text-[#161E46]">
                    Interactive Route Map & Leg Estimates
                  </h2>
                  <p className="text-sm text-[#6D7593]">
                    Click any stop pill or marker below to zoom directly to that location.
                  </p>
                </div>
                <RouteMap
                  stops={stops}
                  focusedStopId={focusedStopId}
                  onSelectStop={setFocusedStopId}
                />

                <div className="rounded-2xl border border-[#E6EFF3] bg-[#F8FCFD] p-4">
                  <h3 className="text-sm font-bold text-[#161E46]">Journey Legs Summary</h3>
                  <div className="mt-3 divide-y divide-[#E6EFF3]">
                    {stops.slice(1).map((stop, idx) => {
                      const prev = stops[idx];
                      const mode = stop.travel_mode_from_prev ?? 'car';
                      const est = estimateLegSummary(prev, stop);
                      return (
                        <div
                          key={stop.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                        >
                          <span className="font-semibold text-[#161E46]">
                            <button
                              type="button"
                              onClick={() => handleFocusStopOnMap(prev.id)}
                              className="hover:text-[#1B9C99] hover:underline underline-offset-2"
                            >
                              {prev.name}
                            </button>{' '}
                            →{' '}
                            <button
                              type="button"
                              onClick={() => handleFocusStopOnMap(stop.id)}
                              className="hover:text-[#1B9C99] hover:underline underline-offset-2"
                            >
                              {stop.name}
                            </button>
                          </span>
                          <div className="flex items-center gap-3 text-xs">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-semibold ${TRAVEL_MODE_META[mode].colorClass}`}
                            >
                              <TravelModeIcon mode={mode} className="h-3.5 w-3.5" />
                              {TRAVEL_MODE_META[mode].label}
                            </span>
                            <span className="font-mono text-[#6D7593] tabular-nums">
                              {est.distanceKm != null ? `~${est.distanceKm} km` : 'Custom distance'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'expenses' && (
              <ExpensesPanel
                tripId={trip.id}
                currency={trip.base_currency}
                defaultDate={trip.start_date}
                expenses={expenses}
                members={members}
                currentMember={currentMember}
                isClosed={isClosed}
                allSettled={allSettled}
                onRefresh={refreshAndBroadcast}
                onError={(msg) => setErrorBanner(msg)}
              />
            )}

            {activeTab === 'members' && (
              <MembersPanel
                trip={trip}
                currency={trip.base_currency}
                members={members}
                expenses={expenses}
                settlementPayments={settlement_payments}
                currentMember={currentMember}
                onSelectMember={handleDemoActAs}
                onRefresh={refreshAndBroadcast}
                onError={(msg) => setErrorBanner(msg)}
              />
            )}

            {activeTab === 'settlement' && (
              <SettlementDashboard
                trip={trip}
                members={members}
                expenses={expenses}
                settlementPayments={settlement_payments}
                currentMember={currentMember}
                onRefresh={refreshAndBroadcast}
                onError={(msg) => setErrorBanner(msg)}
              />
            )}
          </main>
        </div>
      </div>

      {/* Mobile Sticky Bottom Tab Navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-[#D9ECF2] bg-white/95 backdrop-blur-md md:hidden">
        {tabs.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-bold ${
                active ? 'text-[#1B9C99]' : 'text-[#6D7593]'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
