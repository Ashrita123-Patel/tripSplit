'use client';

import { X } from 'lucide-react';
import type { TravelMode, TripStop } from '@/types/trip';
import { TRAVEL_MODE_META, TravelModeIcon } from '@/components/ui/TravelModeBadge';

const ALL_MODES: TravelMode[] = ['car', 'bus', 'train', 'flight', 'bike', 'walking'];

interface StopModalProps {
  editingStop: TripStop | null;
  insertModalIndex: number | null;
  stops: TripStop[];
  stopName: string;
  travelMode: TravelMode;
  arrivalAt: string;
  departureAt: string;
  durationMins: string;
  notes: string;
  busy: boolean;
  onStopNameChange: (value: string) => void;
  onInsertIndexChange: (index: number) => void;
  onTravelModeChange: (mode: TravelMode) => void;
  onArrivalAtChange: (value: string) => void;
  onDepartureAtChange: (value: string) => void;
  onDurationMinsChange: (value: string) => void;
  onNotesChange: (value: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export default function StopModal({
  editingStop,
  insertModalIndex,
  stops,
  stopName,
  travelMode,
  arrivalAt,
  departureAt,
  durationMins,
  notes,
  busy,
  onStopNameChange,
  onInsertIndexChange,
  onTravelModeChange,
  onArrivalAtChange,
  onDepartureAtChange,
  onDurationMinsChange,
  onNotesChange,
  onClose,
  onSubmit,
}: StopModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-lg font-bold text-slate-900">
            {editingStop ? `Edit Stop: ${editingStop.name}` : 'Add Route Stop'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Stop / City Name *
            </label>
            <input
              type="text"
              required
              value={stopName}
              onChange={(e) => onStopNameChange(e.target.value)}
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
                onChange={(e) => onInsertIndexChange(Number(e.target.value))}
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
                    onClick={() => onTravelModeChange(m)}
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
                onChange={(e) => onArrivalAtChange(e.target.value)}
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
                onChange={(e) => onDepartureAtChange(e.target.value)}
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
              onChange={(e) => onDurationMinsChange(e.target.value)}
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
              onChange={(e) => onNotesChange(e.target.value)}
              placeholder="Hotel check-in details, meeting point, must-see spots…"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-full bg-[#1B9C99] px-5 py-2 text-sm font-bold text-white hover:bg-[#15827F] disabled:opacity-50"
            >
              {busy ? 'Saving…' : editingStop ? 'Save Changes' : 'Add Stop'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
