'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Maximize2, Navigation } from 'lucide-react';
import type { TripStop } from '@/types/trip';
import { lookupCuratedCity, resolveStopCoordinates } from '@/lib/geo/stops';
import { TRAVEL_MODE_META } from '@/components/ui/TravelModeBadge';

interface RouteMapProps {
  stops: TripStop[];
  focusedStopId?: string | null;
  onSelectStop?: (stopId: string | null) => void;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function RouteMap({
  stops,
  focusedStopId = null,
  onSelectStop,
}: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersByStopIdRef = useRef<Map<string, L.Marker>>(new Map());
  const boundsRef = useRef<[number, number][]>([]);
  const lastViewKeyRef = useRef<string>('');
  const [geocodedByName, setGeocodedByName] = useState<
    Record<string, { lat: number; lng: number } | null>
  >({});

  // Geocode any stop missing both stored coordinates and curated city fallback
  useEffect(() => {
    let active = true;
    const missingNames = Array.from(
      new Set(
        stops
          .filter((s) => s.lat == null && s.lng == null && !lookupCuratedCity(s.name))
          .map((s) => s.name.trim())
          .filter((name) => name.length > 0 && !(name.toLowerCase() in geocodedByName))
      )
    );

    if (missingNames.length === 0) return;

    (async () => {
      const resolvedEntries = await Promise.all(
        missingNames.map(async (name) => [name.toLowerCase(), await resolveStopCoordinates(name)] as const)
      );
      if (!active) return;
      setGeocodedByName((prev) => {
        const next = { ...prev };
        for (const [k, coords] of resolvedEntries) {
          next[k] = coords;
        }
        return next;
      });
    })();

    return () => {
      active = false;
    };
  }, [stops, geocodedByName]);

  const mappableStops = useMemo(() => {
    return stops
      .map((s) => {
        const fallback =
          lookupCuratedCity(s.name) ?? geocodedByName[s.name.trim().toLowerCase()] ?? null;
        const lat = s.lat ?? fallback?.lat ?? null;
        const lng = s.lng ?? fallback?.lng ?? null;
        return lat != null && lng != null ? { ...s, lat, lng } : null;
      })
      .filter((s): s is TripStop & { lat: number; lng: number } => s !== null);
  }, [stops, geocodedByName]);

  useEffect(() => {
    if (!containerRef.current) {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      markersByStopIdRef.current.clear();
      boundsRef.current = [];
      return;
    }

    if (!mapRef.current) {
      mapRef.current = L.map(containerRef.current, {
        scrollWheelZoom: false,
      }).setView([26.5, 75.5], 6);

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(mapRef.current);
    }

    const map = mapRef.current;

    // Clear existing layers except base tile layer
    map.eachLayer((layer) => {
      if (!(layer instanceof L.TileLayer)) {
        map.removeLayer(layer);
      }
    });
    markersByStopIdRef.current.clear();

    if (mappableStops.length === 0) {
      boundsRef.current = [];
      return;
    }

    const bounds: [number, number][] = [];

    for (let i = 0; i < mappableStops.length; i++) {
      const stop = mappableStops[i];
      bounds.push([stop.lat, stop.lng]);

      const badgeColor =
        stop.stop_type === 'origin'
          ? '#1B9C99'
          : stop.stop_type === 'destination'
            ? '#E11D48'
            : '#161E46';

      const icon = L.divIcon({
        className: 'tripsplit-marker',
        html: `<div style="width:28px;height:28px;border-radius:9999px;background:${badgeColor};color:white;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;border:2px solid white;box-shadow:0 2px 6px rgba(0,0,0,0.28);">${stop.order_index + 1}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      const modeText = stop.travel_mode_from_prev
        ? `<div style="margin-top:4px;font-size:11px;color:#475569;">Arrived by: <strong>${escapeHtml(TRAVEL_MODE_META[stop.travel_mode_from_prev].label)}</strong></div>`
        : '';

      const marker = L.marker([stop.lat, stop.lng], { icon })
        .addTo(map)
        .bindPopup(
          `<div style="min-width:160px;">
            <div style="font-size:10px;text-transform:uppercase;color:${badgeColor};font-weight:700;">${escapeHtml(stop.stop_type)}</div>
            <div style="font-size:14px;font-weight:700;color:#161E46;">${escapeHtml(stop.name)}</div>
            ${modeText}
            ${stop.notes ? `<div style="margin-top:4px;font-size:11px;color:#6D7593;">${escapeHtml(stop.notes)}</div>` : ''}
          </div>`
        );

      marker.on('click', () => {
        onSelectStop?.(stop.id);
        map.flyTo([stop.lat, stop.lng], Math.max(map.getZoom(), 11), { duration: 0.6 });
      });

      markersByStopIdRef.current.set(stop.id, marker);

      if (i > 0) {
        const prev = mappableStops[i - 1];
        const mode = stop.travel_mode_from_prev ?? 'car';
        const color = TRAVEL_MODE_META[mode].hex;
        L.polyline(
          [
            [prev.lat, prev.lng],
            [stop.lat, stop.lng],
          ],
          {
            color,
            weight: 4,
            opacity: 0.85,
            dashArray: mode === 'flight' ? '8, 8' : undefined,
          }
        ).addTo(map);
      }
    }

    boundsRef.current = bounds;

    const viewKey = mappableStops.map((s) => `${s.id}:${s.lat}:${s.lng}`).join('|');
    if (lastViewKeyRef.current !== viewKey) {
      lastViewKeyRef.current = viewKey;
      if (!focusedStopId) {
        if (bounds.length === 1) {
          map.setView(bounds[0], 10);
        } else {
          map.fitBounds(bounds, { padding: [36, 36] });
        }
      }
    }
  }, [mappableStops, focusedStopId, onSelectStop]);

  // Fly to focused stop and open its popup whenever `focusedStopId` changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mappableStops.length === 0) return;

    if (!focusedStopId) {
      if (boundsRef.current.length === 1) {
        map.flyTo(boundsRef.current[0], 10, { duration: 0.6 });
      } else if (boundsRef.current.length > 1) {
        map.flyToBounds(boundsRef.current, { padding: [36, 36], duration: 0.6 });
      }
      map.closePopup();
      return;
    }

    const target = mappableStops.find((s) => s.id === focusedStopId);
    if (!target) return;

    map.flyTo([target.lat, target.lng], 12, { duration: 0.7 });
    const marker = markersByStopIdRef.current.get(target.id);
    if (marker) {
      marker.openPopup();
    }
  }, [focusedStopId, mappableStops]);

  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  if (mappableStops.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[#CBE4EC] bg-[#F8FCFD] p-8 text-center">
        <p className="text-sm font-bold text-[#161E46]">
          Could not locate map coordinates for these stop names yet.
        </p>
        <p className="mt-1 text-xs text-[#6D7593]">
          Your multi-stop route timeline and expenses remain fully functional for any custom destination.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-[#E6EFF3] bg-white shadow-sm">
      {/* Quick Jump Stop Selector Bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E6EFF3] bg-[#F8FCFD] px-4 py-2.5">
        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#161E46]">
          <Navigation className="h-3.5 w-3.5 text-[#1B9C99]" />
          Jump to stop:
        </span>

        {stops.map((stop) => {
          const isMappable = mappableStops.some((m) => m.id === stop.id);
          const isActive = focusedStopId === stop.id;
          return (
            <button
              key={stop.id}
              type="button"
              disabled={!isMappable}
              onClick={() => onSelectStop?.(stop.id)}
              title={
                isMappable
                  ? `Focus map on ${stop.name}`
                  : `Coordinates unavailable for ${stop.name}`
              }
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition disabled:opacity-45 disabled:cursor-not-allowed ${
                isActive
                  ? 'bg-[#1B9C99] text-white shadow-2xs'
                  : 'border border-[#D9ECF2] bg-white text-[#161E46] hover:bg-[#D2F0F7]'
              }`}
            >
              <span
                className={`inline-block h-2 w-2 rounded-full ${
                  isActive
                    ? 'bg-[#FBE067]'
                    : stop.stop_type === 'origin'
                      ? 'bg-[#1B9C99]'
                      : stop.stop_type === 'destination'
                        ? 'bg-[#E11D48]'
                        : 'bg-[#161E46]'
                }`}
              />
              <span>
                {stop.order_index + 1}. {stop.name}
              </span>
            </button>
          );
        })}

        {focusedStopId && (
          <button
            type="button"
            onClick={() => onSelectStop?.(null)}
            className="ml-auto inline-flex items-center gap-1 rounded-full bg-[#FBE067] px-3 py-1 text-xs font-extrabold text-[#161E46] hover:bg-[#F5D342]"
          >
            <Maximize2 className="h-3 w-3" />
            Show Full Route
          </button>
        )}
      </div>

      <div ref={containerRef} className="h-[380px] w-full" />

      <div className="flex flex-wrap items-center gap-3 border-t border-[#E6EFF3] bg-[#F8FCFD] px-4 py-2.5 text-xs text-[#6D7593]">
        <span className="font-bold text-[#161E46]">Route Legend:</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#1B9C99]" /> Origin
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#161E46]" /> Intermediate Stop
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#E11D48]" /> Destination
        </span>
      </div>
    </div>
  );
}
