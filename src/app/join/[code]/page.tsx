'use client';

import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, Calendar, MapPin, UserPlus, Users } from 'lucide-react';
import type { TripBundle } from '@/types/trip';

export default function JoinTripPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = use(params);
  const router = useRouter();

  const [bundle, setBundle] = useState<TripBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState('');
  const [customJoinTime, setCustomJoinTime] = useState('');
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/trips?code=${encodeURIComponent(code)}`, {
          cache: 'no-store',
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Trip not found');
        setBundle(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load invite');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [code]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle || !displayName.trim()) return;
    setJoining(true);
    setError(null);
    try {
      const res = await fetch(`/api/trips/${bundle.trip.id}/members`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          display_name: displayName.trim(),
          joined_at: customJoinTime ? new Date(customJoinTime).toISOString() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not join trip');

      localStorage.setItem(`tripsplit_member_${bundle.trip.id}`, data.member.id);
      router.push(`/trip/${bundle.trip.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join trip');
    } finally {
      setJoining(false);
    }
  };

  const handleSelectExisting = (memberId: string) => {
    if (!bundle) return;
    localStorage.setItem(`tripsplit_member_${bundle.trip.id}`, memberId);
    router.push(`/trip/${bundle.trip.id}`);
  };

  return (
    <div className="min-h-screen bg-[#DAF2F8] px-4 py-10">
      <div className="mx-auto max-w-lg">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3.5 py-1.5 text-xs font-bold text-[#161E46] shadow-2xs hover:bg-white"
        >
          <ArrowLeft className="h-3.5 w-3.5 text-[#1B9C99]" />
          Back to TripSplit
        </Link>

        <div className="mt-4 rounded-[26px] bg-[#1B9C99] p-2 shadow-[0_24px_60px_rgba(22,30,70,0.12)]">
          <div className="rounded-[20px] bg-white p-6 sm:p-8">
            <div className="flex items-center gap-2.5 text-[#1B9C99]">
              <Image
                src="/tripsplit-logo.jpg"
                alt="TripSplit logo"
                width={36}
                height={36}
                className="h-9 w-9 rounded-full object-cover shadow-xs ring-1 ring-[#E6EFF3]"
              />
              <span className="text-xs font-extrabold uppercase tracking-wider">
                Trip Invite · {code.toUpperCase()}
              </span>
            </div>

            {loading ? (
              <div className="mt-6 space-y-3">
                <div className="h-7 w-2/3 animate-pulse rounded-lg bg-[#F2F9FB]" />
                <div className="h-4 w-1/2 animate-pulse rounded bg-[#F2F9FB]" />
                <div className="h-28 animate-pulse rounded-2xl bg-[#F2F9FB]" />
              </div>
            ) : error && !bundle ? (
              <div className="mt-6 rounded-2xl border border-[#F6BBC6] bg-[#FFF2F5] p-4 text-sm text-[#A83857]">
                {error}
              </div>
            ) : bundle ? (
              <div className="mt-4 space-y-6">
                <div>
                  <h1 className="text-2xl font-extrabold text-[#161E46]">{bundle.trip.name}</h1>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#6D7593]">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-[#1B9C99]" />
                      {bundle.stops.map((s) => s.name).join(' → ')}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-[#1B9C99]" />
                      {bundle.trip.start_date} to {bundle.trip.end_date}
                    </span>
                  </div>
                </div>

                {error && (
                  <div className="rounded-xl border border-[#F6BBC6] bg-[#FFF2F5] p-3 text-xs font-medium text-[#A83857]">
                    {error}
                  </div>
                )}

                <form onSubmit={handleJoin} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wide text-[#6D7593]">
                      Your Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Enter your name to join"
                      className="mt-1 w-full rounded-xl border border-[#D9E7ED] px-3.5 py-2.5 text-sm text-[#161E46] focus:border-[#1B9C99] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wide text-[#6D7593]">
                      Join Date & Time (Optional — defaults to now)
                    </label>
                    <input
                      type="datetime-local"
                      value={customJoinTime}
                      onChange={(e) => setCustomJoinTime(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#D9E7ED] px-3.5 py-2 text-sm text-[#161E46] focus:border-[#1B9C99] focus:outline-none"
                    />
                    <p className="mt-1 text-[11px] text-[#6D7593]">
                      Expenses dated before your join time are automatically skipped unless an Admin overrides.
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={joining}
                    className="flex w-full items-center justify-center gap-2 rounded-full bg-[#1B9C99] px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-[#15827F] disabled:opacity-50"
                  >
                    <UserPlus className="h-4 w-4" />
                    {joining ? 'Joining Trip…' : 'Join Trip Now'}
                  </button>
                </form>

                <div className="border-t border-[#E6EFF3] pt-4">
                  <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#6D7593]">
                    <Users className="h-3.5 w-3.5 text-[#1B9C99]" />
                    Already in this trip? Continue as:
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {bundle.members.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => handleSelectExisting(m.id)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#E6EFF3] bg-[#F5FAFC] px-3 py-1.5 text-xs font-bold text-[#161E46] hover:border-[#1B9C99] hover:bg-[#DFF4F2]"
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: m.avatar_color }}
                        />
                        {m.display_name}
                        {m.role === 'admin' && (
                          <span className="text-[10px] text-[#1B9C99]">(Admin)</span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
