'use client';

import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, Calendar, MapPin, UserPlus, Users } from 'lucide-react';
import type { InvitePreview } from '@/types/trip';

export default function JoinTripPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = use(params);
  const router = useRouter();

  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState('');
  const [customJoinTime, setCustomJoinTime] = useState('');
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/trips?code=${encodeURIComponent(code)}`, {
          cache: 'no-store',
        });
        const data = await res.json();
        if (!active) return;
        if (!res.ok) throw new Error(data.error || 'Trip not found');
        setPreview(data);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load invite');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [code]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!preview || !displayName.trim()) return;
    setJoining(true);
    setError(null);
    try {
      const res = await fetch(`/api/trips/${preview.trip.id}/members`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          display_name: displayName.trim(),
          joined_at: customJoinTime ? new Date(customJoinTime).toISOString() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not join trip');

      router.push(`/trip/${preview.trip.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join trip');
    } finally {
      setJoining(false);
    }
  };

  const handleDemoContinueAs = async (memberId: string) => {
    if (!preview?.trip.is_demo) return;
    setJoining(true);
    setError(null);
    try {
      const res = await fetch('/api/demo/act-as', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trip_id: preview.trip.id, member_id: memberId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not open demo trip');
      router.push(`/trip/${preview.trip.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open demo trip');
    } finally {
      setJoining(false);
    }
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
            ) : error && !preview ? (
              <div className="mt-6 rounded-2xl border border-[#F6BBC6] bg-[#FFF2F5] p-4 text-sm text-[#A83857]">
                {error}
              </div>
            ) : preview ? (
              <div className="mt-4 space-y-6">
                <div>
                  <h1 className="text-2xl font-extrabold text-[#161E46]">{preview.trip.name}</h1>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#6D7593]">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-[#1B9C99]" />
                      {preview.stop_names.join(' → ')}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-[#1B9C99]" />
                      {preview.trip.start_date} to {preview.trip.end_date}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5 text-[#1B9C99]" />
                      {preview.member_count} member{preview.member_count === 1 ? '' : 's'}
                    </span>
                  </div>
                </div>

                {error && (
                  <div className="rounded-xl border border-[#F6BBC6] bg-[#FFF2F5] p-3 text-xs font-medium text-[#A83857]">
                    {error}
                  </div>
                )}

                {preview.current_member && (
                  <div className="rounded-2xl border border-[#B4E5E2] bg-[#EFFAF9] p-4">
                    <p className="text-xs font-bold text-[#15827F]">
                      You are already a verified member of this trip.
                    </p>
                    <button
                      type="button"
                      onClick={() => router.push(`/trip/${preview.trip.id}`)}
                      className="mt-2.5 inline-flex items-center gap-2 rounded-full bg-[#1B9C99] px-4 py-2 text-xs font-bold text-white hover:bg-[#15827F]"
                    >
                      Continue as {preview.current_member.display_name} →
                    </button>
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
                    disabled={joining || preview.trip.status === 'closed'}
                    className="flex w-full items-center justify-center gap-2 rounded-full bg-[#1B9C99] px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-[#15827F] disabled:opacity-50"
                  >
                    <UserPlus className="h-4 w-4" />
                    {preview.trip.status === 'closed'
                      ? 'Trip is Closed'
                      : joining
                        ? 'Joining Trip…'
                        : 'Join Trip Now'}
                  </button>
                </form>

                {preview.trip.is_demo && preview.demo_members && preview.demo_members.length > 0 && (
                  <div className="border-t border-[#E6EFF3] pt-4">
                    <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#6D7593]">
                      <Users className="h-3.5 w-3.5 text-[#1B9C99]" />
                      Demo Scenario — Open as:
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {preview.demo_members.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          disabled={joining}
                          onClick={() => handleDemoContinueAs(m.id)}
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
                )}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
