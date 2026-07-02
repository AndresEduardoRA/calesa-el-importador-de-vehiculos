import { formatDistanceToNow } from "date-fns";
import { es } from "date-fns/locale";
import { formatInTimeZone } from "date-fns-tz";

// All display uses Bolivia Standard Time (UTC-4, no DST).
const TZ = "America/La_Paz";

/**
 * ISO date-only strings ("YYYY-MM-DD") are parsed as UTC midnight by the JS spec,
 * which causes an off-by-one day in UTC-negative timezones.
 *
 * Appending "T12:00:00" makes the runtime treat them as local noon, which is safe
 * for any ±12h offset while preserving the intended calendar date.
 */
function parseMaybeDate(iso: string): Date {
  return new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
}

/**
 * Formats a date as "02 jul 2026".
 */
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";

  const date = parseMaybeDate(iso);

  if (isNaN(date.getTime())) return "—";

  return formatInTimeZone(date, TZ, "dd MMM yyyy", {
    locale: es,
  });
}

/**
 * Formats a datetime as "02 jul 2026 14:30".
 */
export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";

  const date = new Date(iso);

  if (isNaN(date.getTime())) return "—";

  return formatInTimeZone(date, TZ, "dd MMM yyyy HH:mm", {
    locale: es,
  });
}

/**
 * Returns a human-readable relative time.
 */
export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return "—";

  const date = new Date(iso);

  if (isNaN(date.getTime())) return "—";

  const diff = Date.now() - date.getTime();

  // Preserve previous behavior.
  if (diff < 60_000) {
    return "ahora";
  }

  return formatDistanceToNow(date, {
    addSuffix: true,
    locale: es,
  });
}

/**
 * Converts a <input type="datetime-local"> value ("2025-05-20T10:00")
 * to a UTC ISO string preserving the user's local-time intent.
 *
 * JS parses datetime-local strings as local time, so calling toISOString()
 * correctly converts them to UTC.
 */
export function localInputToISO(
  value: string | null | undefined
): string | null {
  if (!value) return null;

  const date = new Date(value);

  if (isNaN(date.getTime())) return null;

  return date.toISOString();
}