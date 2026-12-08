'use client';

import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Clock,
  MapPin,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { TravelMode, TripStop } from '@/types/trip';
import { estimateLegSummary } from '@/lib/geo/stops';
import { TRAVEL_MODE_META, TravelModeIcon } from '@/components/ui/TravelModeBadge';

const ALL_MODES: TravelMode[] = ['car', 'bus', 'train', 'flight', 'bike', 'walking'];

interface RoutePlannerProps {
  tripId: string;
  stops: TripStop[];
  isClosed: boolean;
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
  onViewStopOnMap?: (stopId: string) => void;
}

interface StopSuggestion {
  stop_name: string;
  places: string[];
  foods: string[];
  source: string;
}

function formatDateTimeShort(iso: string | null): string {
  if (!iso) return 'Not set';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function toDatetimeLocal(iso: string | null): string {
  if (!iso) return '';
  return iso.slice(0, 16);
}

function formatDuration(mins: number | null): string {
  if (mins == null || mins <= 0) return '—';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export default function RoutePlanner({
  tripId,
  stops,
  isClosed,
  onRefresh,
  onError,
  onViewStopOnMap,
}: RoutePlannerProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [insertModalIndex, setInsertModalIndex] = useState<number | null>(null);
  const [editingStop, setEditingStop] = useState<TripStop | null>(null);
  const [suggestionsByStop, setSuggestionsByStop] = useState<Record<string, StopSuggestion>>({});
  const [loadingSuggestionId, setLoadingSuggestionId] = useState<string | null>(null);

  // Form states
  const [stopName, setStopName] = useState('');
  const [travelMode, setTravelMode] = useState<TravelMode>('car');
  const [arrivalAt, setArrivalAt] = useState('');
  const [departureAt, setDepartureAt] = useState('');
  const [durationMins, setDurationMins] = useState('');
  const [notes, setNotes] = useState('');

  const openInsertModal = (index: number) => {
    setEditingStop(null);
    setInsertModalIndex(index);
    setStopName('');
    setTravelMode('car');
    setArrivalAt('');
    setDepartureAt('');
    setDurationMins('');
    setNotes('');
  };

  const openEditModal = (stop: TripStop) => {
    setInsertModalIndex(null);
    setEditingStop(stop);
    setStopName(stop.name);
    setTravelMode(stop.travel_mode_from_prev ?? 'car');
    setArrivalAt(toDatetimeLocal(stop.arrival_at));
    setDepartureAt(toDatetimeLocal(stop.departure_at));
    setDurationMins(stop.duration_minutes != null ? String(stop.duration_minutes) : '');
    setNotes(stop.notes ?? '');
  };

  const closeModal = () => {
    setInsertModalIndex(null);
    setEditingStop(null);
  };

  const computeDuration = (arr: string, dep: string, manual: string): number | null => {
    if (manual.trim() !== '') {
      const parsed = Number(manual);
      if (Number.isFinite(parsed) && parsed >= 0) return Math.round(parsed);
    }
    if (arr && dep) {
      const diff = Math.round((Date.parse(dep) - Date.parse(arr)) / 60000);
      if (diff >= 0) return diff;
    }
    return null;
  };

  const handleSaveStop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stopName.trim()) return;
    setBusyId(editingStop ? editingStop.id : 'insert');

    try {
      const computedDur = computeDuration(arrivalAt, departureAt, durationMins);
      const arrivalIso = arrivalAt ? new Date(arrivalAt).toISOString() : null;
      const departureIso = departureAt ? new Date(departureAt).toISOString() : null;

      if (editingStop) {
        const res = await fetch(`/api/trips/${tripId}/stops`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'update',
            stop_id: editingStop.id,
            name: stopName.trim(),
            travel_mode_from_prev: editingStop.order_index === 0 ? null : travelMode,
            arrival_at: arrivalIso,
            departure_at: departureIso,
            duration_minutes: computedDur,
            notes: notes.trim(),
            expected_version: editingStop.version,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to update stop');
      } else if (insertModalIndex !== null) {
        const res = await fetch(`/api/trips/${tripId}/stops`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: stopName.trim(),
            insert_index: insertModalIndex,
            travel_mode_from_prev: insertModalIndex === 0 ? null : travelMode,
            arrival_at: arrivalIso,
            departure_at: departureIso,
            duration_minutes: computedDur,
            notes: notes.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to insert stop');
      }

      closeModal();
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not save stop');
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleModeChange = async (stop: TripStop, newMode: TravelMode) => {
    setBusyId(stop.id);
    try {
      const res = await fetch(`/api/trips/${tripId}/stops`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update',
          stop_id: stop.id,
          travel_mode_from_prev: newMode,
          expected_version: stop.version,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to change travel mode');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update travel mode');
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleMoveStop = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= stops.length) return;
    const ordered = [...stops];
    const [moved] = ordered.splice(index, 1);
    ordered.splice(target, 0, moved);

    setBusyId(moved.id);
    try {
      const res = await fetch(`/api/trips/${tripId}/stops`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reorder',
          ordered_ids: ordered.map((s) => s.id),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to reorder stops');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not reorder stops');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteStop = async (stop: TripStop) => {
    if (stops.length <= 2) {
      onError('A route requires at least an origin and a destination.');
      return;
    }
    setBusyId(stop.id);
    try {
      const res = await fetch(`/api/trips/${tripId}/stops?stop_id=${stop.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to remove stop');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not remove stop');
    } finally {
      setBusyId(null);
    }
  };

  const handleFetchSuggestions = async (stop: TripStop) => {
    setLoadingSuggestionId(stop.id);
    try {
      const res = await fetch('/api/suggestions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stop_name: stop.name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load suggestions');
      setSuggestionsByStop((prev) => ({ ...prev, [stop.id]: data }));
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Suggestions unavailable right now');
    } finally {
      setLoadingSuggestionId(null);
    }
  };

  return (
    <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-[#161E46]">Multi-Stop Route Timeline</h2>
          <p className="text-sm text-[#6D7593]">
            Add intermediate stops anywhere, reorder stops, or switch travel modes between any two consecutive stops.
          </p>
        </div>
        {!isClosed && (
          <button
            type="button"
            onClick={() => openInsertModal(Math.max(1, stops.length - 1))}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#1B9C99] px-4 py-2 text-sm font-bold text-white shadow-xs transition hover:bg-[#15827F]"
          >
            <Plus className="h-4 w-4" />
            Add Stop
          </button>
        )}
      </div>

      <div className="space-y-2">
        {stops.map((stop, idx) => {
          const prevStop = idx > 0 ? stops[idx - 1] : null;
          const legSummary = prevStop ? estimateLegSummary(prevStop, stop) : null;
          const mode = stop.travel_mode_from_prev ?? 'car';
          const modeMeta = TRAVEL_MODE_META[mode];
          const suggestion = suggestionsByStop[stop.id];

          const roleBadge =
            stop.stop_type === 'origin'
              ? 'bg-[#DFF4F2] text-[#15827F] border-[#B4E5E2]'
              : stop.stop_type === 'destination'
                ? 'bg-[#FCE8EE] text-[#A83857] border-[#F6BBC6]'
                : 'bg-[#D2F0F7] text-[#161E46] border-[#B6E4F0]';

          return (
            <div key={stop.id}>
              {/* Leg connector between previous stop and current stop */}
              {idx > 0 && prevStop && (
                <div className="relative my-1.5 ml-5 border-l-2 border-dashed border-slate-300 pl-6 py-2">
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white/90 px-3 py-2 shadow-2xs">
                    <span className="text-xs font-medium text-slate-500">
                      {prevStop.name} → {stop.name}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold ${modeMeta.colorClass}`}
                      >
                        <TravelModeIcon mode={mode} className="h-3.5 w-3.5" />
                        <select
                          aria-label={`Travel mode from ${prevStop.name} to ${stop.name}`}
                          disabled={isClosed || busyId === stop.id}
                          value={mode}
                          onChange={(e) => handleModeChange(stop, e.target.value as TravelMode)}
                          className="bg-transparent font-semibold outline-none cursor-pointer disabled:cursor-not-allowed"
                        >
                          {ALL_MODES.map((m) => (
                            <option key={m} value={m} className="text-slate-900 bg-white">
                              {TRAVEL_MODE_META[m].label}
                            </option>
                          ))}
                        </select>
                      </span>
                    </div>

                    {legSummary?.distanceKm != null && (
                      <span className="text-xs text-slate-500 tabular-nums">
                        ~{legSummary.distanceKm} km · {formatDuration(legSummary.estimatedMinutes)}
                      </span>
                    )}

                    {!isClosed && (
                      <button
                        type="button"
                        onClick={() => openInsertModal(idx)}
                        className="ml-auto inline-flex items-center gap-1 rounded-full border border-[#B4E5E2] bg-[#EFFAF9] px-3 py-1 text-xs font-bold text-[#15827F] transition hover:bg-[#DFF4F2]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Insert stop here
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Stop Card */}
              <div className="rounded-2xl border border-[#E6EFF3] bg-white p-4 shadow-[0_4px_16px_rgba(22,30,70,0.03)] transition hover:border-[#B4E5E2]">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1B9C99] text-sm font-extrabold text-white">
                      {idx + 1}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        {onViewStopOnMap ? (
                          <button
                            type="button"
                            onClick={() => onViewStopOnMap(stop.id)}
                            className="inline-flex items-center gap-1.5 text-left text-base font-extrabold text-[#161E46] hover:text-[#1B9C99] transition group"
                            title={`Locate ${stop.name} on map`}
                          >
                            <span className="underline decoration-[#D2F0F7] decoration-2 underline-offset-4 group-hover:decoration-[#1B9C99]">
                              {stop.name}
                            </span>
                            <MapPin className="h-3.5 w-3.5 text-[#1B9C99] opacity-75 group-hover:opacity-100" />
                          </button>
                        ) : (
                          <h3 className="text-base font-extrabold text-[#161E46]">{stop.name}</h3>
                        )}
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${roleBadge}`}
                        >
                          {stop.stop_type}
                        </span>
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-slate-400" />
                          Arr: <strong className="text-slate-700">{formatDateTimeShort(stop.arrival_at)}</strong>
                        </span>
                        <span>
                          Dep: <strong className="text-slate-700">{formatDateTimeShort(stop.departure_at)}</strong>
                        </span>
                        <span>
                          Stay: <strong className="text-slate-700">{formatDuration(stop.duration_minutes)}</strong>
                        </span>
                      </div>

                      {stop.notes && (
                        <p className="mt-2 text-sm text-slate-600">{stop.notes}</p>
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleFetchSuggestions(stop)}
                      disabled={loadingSuggestionId === stop.id}
                      className="inline-flex items-center gap-1 rounded-full border border-[#F6DF78] bg-[#FEF5CC] px-3 py-1.5 text-xs font-bold text-[#8E6A06] transition hover:bg-[#FBE067] disabled:opacity-50"
                      title="Suggest sightseeing places & local foods"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {loadingSuggestionId === stop.id ? 'Loading…' : 'Local Tips'}
                    </button>

                    {!isClosed && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleMoveStop(idx, -1)}
                          disabled={idx === 0 || busyId === stop.id}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                          title="Move stop earlier"
                        >
                          <ArrowUp className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveStop(idx, 1)}
                          disabled={idx === stops.length - 1 || busyId === stop.id}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                          title="Move stop later"
                        >
                          <ArrowDown className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(stop)}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                          title="Edit stop"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteStop(stop)}
                          disabled={stops.length <= 2 || busyId === stop.id}
                          className="rounded-lg border border-slate-200 p-1.5 text-rose-600 hover:bg-rose-50 disabled:opacity-35"
                          title={stops.length <= 2 ? 'Minimum 2 stops required' : 'Remove stop'}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Local Tips Panel */}
                {suggestion && (
                  <div className="mt-3 rounded-xl border border-amber-200/70 bg-amber-50/60 p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-amber-900">
                        <MapPin className="mr-1 inline h-3.5 w-3.5" />
                        Suggested Places & Food in {suggestion.stop_name}
                      </span>
                      <span className="rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 uppercase">
                        {suggestion.source}
                      </span>
                    </div>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <div>
                        <p className="font-semibold text-slate-700">Places to Visit</p>
                        <ul className="mt-1 list-disc pl-4 text-slate-600 space-y-0.5">
                          {suggestion.places.map((p) => (
                            <li key={p}>{p}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <p className="font-semibold text-slate-700">Local Food to Try</p>
                        <ul className="mt-1 list-disc pl-4 text-slate-600 space-y-0.5">
                          {suggestion.foods.map((f) => (
                            <li key={f}>{f}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Insert / Edit Stop Modal */}
      {(insertModalIndex !== null || editingStop !== null) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-lg font-bold text-slate-900">
                {editingStop ? `Edit Stop: ${editingStop.name}` : 'Add Route Stop'}
              </h3>
              <button
                type="button"
                onClick={closeModal}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveStop} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Stop / City Name *
                </label>
                <input
                  type="text"
                  required
                  value={stopName}
                  onChange={(e) => setStopName(e.target.value)}
                  placeholder="e.g., Ajmer"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>

              {!editingStop && insertModalIndex !== null && stops.length >= 2 && (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-[#6D7593]">
                    Where to Add
                  </label>
                  <select
                    value={insertModalIndex}
                    onChange={(e) => setInsertModalIndex(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-[#D9E7ED] bg-white px-3 py-2 text-sm text-[#161E46] focus:border-[#1B9C99] focus:outline-none"
                  >
                    {stops.slice(1).map((nextStop, i) => {
                      const insertAt = i + 1;
                      const prevStop = stops[i];
                      return (
                        <option key={nextStop.id} value={insertAt}>
                          Between {prevStop.name} → {nextStop.name} (keeps {stops[stops.length - 1].name} as destination)
                        </option>
                      );
                    })}
                    <option value={stops.length}>
                      At the end (make this the new Destination)
                    </option>
                  </select>
                </div>
              )}

              {(editingStop ? editingStop.order_index > 0 : (insertModalIndex ?? 1) > 0) && (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Travel Mode from Previous Stop
                  </label>
                  <div className="mt-1.5 grid grid-cols-3 gap-2">
                    {ALL_MODES.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setTravelMode(m)}
                        className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-bold transition ${
                          travelMode === m
                            ? 'border-[#1B9C99] bg-[#DFF4F2] text-[#15827F]'
                            : 'border-[#E6EFF3] bg-white text-[#6D7593] hover:bg-[#F5FAFC]'
                        }`}
                      >
                        <TravelModeIcon mode={m} className="h-3.5 w-3.5" />
                        <span>{TRAVEL_MODE_META[m].label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Planned Arrival
                  </label>
                  <input
                    type="datetime-local"
                    value={arrivalAt}
                    onChange={(e) => setArrivalAt(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Planned Departure
                  </label>
                  <input
                    type="datetime-local"
                    value={departureAt}
                    onChange={(e) => setDepartureAt(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Stay Duration (minutes, optional — auto-calculated if arrival & departure set)
                </label>
                <input
                  type="number"
                  min={0}
                  value={durationMins}
                  onChange={(e) => setDurationMins(e.target.value)}
                  placeholder="e.g., 180"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Stop Notes
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Hotel check-in details, meeting point, must-see spots…"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeModal}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId !== null}
                  className="rounded-full bg-[#1B9C99] px-5 py-2 text-sm font-bold text-white hover:bg-[#15827F] disabled:opacity-50"
                >
                  {busyId ? 'Saving…' : editingStop ? 'Save Changes' : 'Add Stop'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
