
/*
============================================================================
Date, Time, and Formatting Utilities
============================================================================

Purpose:
  Provides shared formatting and conversion functions used throughout
  the EvalSuite frontend.

Responsibilities:
  - Formats timestamps as localized dates and date-time strings.
  - Formats durations and countdown clock values.
  - Converts timestamps to and from local datetime input values.
  - Formats numeric values without unnecessary decimal places.
  - Converts underscore-separated identifiers into title case.

Conventions:
  - Timestamps are represented as Unix epoch milliseconds.
  - Duration and clock values are represented in seconds.
  - Date formatting uses the browser's default locale and time zone.

============================================================================
*/

// Formats an epoch-millisecond timestamp as a localized date and time.
// Returns an em dash when the supplied value is falsy.
export function formatDateTime(ms: number | null | undefined): string {
  if (!ms) return "—";
  return new Date(ms).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Formats an epoch-millisecond timestamp as a localized date.
// Returns an em dash when the supplied value is falsy.
export function formatDate(ms: number | null | undefined): string {
  if (!ms) return "—";
  return new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

// Formats a duration in seconds using hours, minutes, and seconds
// where applicable. Negative values are clamped to zero and fractional
// values are rounded to the nearest whole second.
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m ${String(sec).padStart(2, "0")}s`;
  if (m > 0) return `${m}m ${String(sec).padStart(2, "0")}s`;
  return `${sec}s`;
}

// Formats a duration in seconds as a countdown clock.
// Uses MM:SS when the duration is below one hour and H:MM:SS otherwise.
// Negative values are clamped to zero and fractional values are floored.
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

// Converts an epoch-millisecond timestamp into the local date and time
// string format expected by an HTML datetime-local input.
export function toLocalInput(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Converts a local datetime input value into an epoch-millisecond timestamp.
export function fromLocalInput(value: string): number {
  return new Date(value).getTime();
}

// Formats a number without unnecessary decimal places.
// Integer values are returned unchanged; non-integer values are rounded
// to two decimal places before trailing zeros and the decimal point are removed.
export function formatNumber(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

// Converts underscore-separated text into a space-separated string
// and capitalizes its first character.
export function titleCase(s: string): string {
  return s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}
