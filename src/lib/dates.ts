// All display uses Bolivia Standard Time (UTC-4, no DST).
const TZ = "America/La_Paz";

// ISO date-only strings ("YYYY-MM-DD") are parsed as UTC midnight by the JS spec,
// which causes an off-by-one day in UTC-negative timezones. Appending "T12:00:00"
// makes the runtime treat them as local noon, which is safe for any ±12h offset.
function parseMaybeDate(iso: string): Date {
  return new Date(iso.length === 10 ? iso + "T12:00:00" : iso);
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return parseMaybeDate(iso).toLocaleDateString("es-BO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: TZ,
  });
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("es-BO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TZ,
  });
}

export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return "ahora";
  if (min < 60) return `hace ${min} min`;
  const hrs = Math.round(min / 60);
  if (hrs < 24) return `hace ${hrs} h`;
  const days = Math.round(hrs / 24);
  if (days < 30) return `hace ${days} d`;
  return fmtDate(iso);
}

/**
 * Converts a <input type="datetime-local"> value ("2025-05-20T10:00") to a UTC ISO
 * string that preserves the user's local-time intent. Call this client-side only,
 * inside a form submit handler, before passing FormData to a server action.
 *
 * JS parses datetime-local strings without a TZ suffix as local time, so
 * `new Date("2025-05-20T10:00").toISOString()` correctly returns the UTC equivalent.
 */
export function localInputToISO(value: string | null | undefined): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (isNaN(d.getTime())) return null;
  return d.toISOString();
}
