/**
 * Format an ISO timestamp (or current time when omitted) for HTML `<input type="datetime-local">`.
 */
export function toLocalDateTimeInput(iso?: string | null): string {
  const date = iso ? new Date(iso) : new Date();
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${safeDate.getFullYear()}-${pad(safeDate.getMonth() + 1)}-${pad(safeDate.getDate())}T${pad(safeDate.getHours())}:${pad(safeDate.getMinutes())}`;
}

/**
 * Convert an HTML `datetime-local` input string back into a UTC ISO string, or `null` if empty/invalid.
 */
export function fromLocalDateTimeInput(value: string): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/**
 * Format an ISO timestamp in a compact localized date/time string for UI lists and badges.
 */
export function formatShortDateTime(iso?: string | null, fallback = '—'): string {
  if (!iso) return fallback;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return parsed.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
