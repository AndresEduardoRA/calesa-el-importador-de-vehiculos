import { format, formatDistanceToNow } from 'date-fns'
import { es } from 'date-fns/locale'
import { formatInTimeZone, fromZonedTime, toZonedTime } from 'date-fns-tz'

// All display uses Bolivia Standard Time (UTC-4, no DST).
const TZ = 'America/La_Paz'

/**
 * ISO date-only strings ("YYYY-MM-DD") are parsed as UTC midnight by the JS spec,
 * which causes an off-by-one day in UTC-negative timezones.
 *
 * Appending "T12:00:00" makes the runtime treat them as local noon, which is safe
 * for any ±12h offset while preserving the intended calendar date.
 */
function parseMaybeDate(iso: string): Date {
  return new Date(iso.length === 10 ? `${iso}T12:00:00` : iso)
}

/**
 * Formats a date as "02 jul 2026".
 */
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) {
    return '—'
  }

  const date = parseMaybeDate(iso)

  if (isNaN(date.getTime())) {
    return '—'
  }

  return formatInTimeZone(date, TZ, 'dd MMM yyyy', {
    locale: es,
  })
}

/**
 * Formats a datetime as "02 jul 2026 14:30".
 */
export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) {
    return '—'
  }

  const date = new Date(iso)

  if (isNaN(date.getTime())) {
    return '—'
  }

  return formatInTimeZone(date, TZ, 'dd MMM yyyy HH:mm', {
    locale: es,
  })
}

/**
 * Returns a human-readable relative time.
 */
export function relativeTime(iso: string | null | undefined): string {
  if (!iso) {
    return '—'
  }

  const date = new Date(iso)

  if (isNaN(date.getTime())) {
    return '—'
  }

  const diff = Date.now() - date.getTime()

  // Preserve previous behavior.
  if (diff < 60_000) {
    return 'ahora'
  }

  return formatDistanceToNow(date, {
    addSuffix: true,
    locale: es,
  })
}

/**
 * Converts a <input type="datetime-local"> value ("2025-05-20T10:00")
 * to a UTC ISO string preserving the user's local-time intent.
 *
 * JS parses datetime-local strings as local time, so calling toISOString()
 * correctly converts them to UTC.
 */
export function localInputToISO(
  value: string | null | undefined,
): string | null {
  if (!value) {
    return null
  }

  const date = new Date(value)

  if (isNaN(date.getTime())) {
    return null
  }

  return date.toISOString()
}

/* ───────────────────────────────────────────────────────────────────────────
   Zona horaria de subastas (yard) — hora de pared literal, sin offset
   ---------------------------------------------------------------------------
   `auction_date` / `auction_end_at` se guardan como la hora de PARED del yard
   (los segmentos vienen tal cual del scrape, sin desplazar por zona). Estos
   helpers son la ÚNICA fuente de verdad; usar SIEMPRE zonas IANA, nunca
   abreviaturas (CDT/CST) ni offsets manuales.
   ─────────────────────────────────────────────────────────────────────────── */

/** Zona IANA por defecto del yard cuando el vehículo no trae una. */
export const DEFAULT_YARD_TZ = 'America/Los_Angeles'

/** Zonas de referencia para mostrar/editar la hora de subasta. */
export const ZONES = [
  { key: 'yard' as const, short: 'Hora del yard', tz: null },
  { key: 'bolivia' as const, short: 'Bolivia (UTC-4)', tz: 'America/La_Paz' },
  { key: 'chile' as const, short: 'Chile', tz: 'America/Santiago' },
] as const

export type ZoneKey = (typeof ZONES)[number]['key']

const pad2 = (n: number) => String(n).padStart(2, '0')

/**
 * Parsea una hora de pared "YYYY-MM-DDTHH:mm" (o con espacio) a un Date local
 * cuyos componentes coinciden EXACTAMENTE con los del string (no desplaza por
 * la zona del navegador). Devuelve null si no matchea.
 */
export function parseWallClock(v: string | null | undefined): Date | null {
  if (!v) {
    return null
  }
  const m = v.match(/(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/)
  if (!m) {
    return null
  }
  const d = new Date(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    Number(m[4]),
    Number(m[5]),
  )
  return isNaN(d.getTime()) ? null : d
}

/** Parsea una fecha "YYYY-MM-DD" a un Date local (mediodía implícito, sin hora). */
export function parseDateOnly(v: string | null | undefined): Date | null {
  if (!v) {
    return null
  }
  const m = v.match(/(\d{4})-(\d{2})-(\d{2})/)
  if (!m) {
    return null
  }
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return isNaN(d.getTime()) ? null : d
}

/** Serializa un Date a "YYYY-MM-DD" (componentes locales, para inputs hidden). */
export function serializeDateOnly(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

/** Serializa un Date a "YYYY-MM-DDTHH:mm" (componentes locales, para hidden). */
export function serializeWallClock(d: Date): string {
  return `${serializeDateOnly(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/**
 * Reinterpreta la hora de pared de `d` desde `fromTz` hacia `toTz`.
 * Recalcula SIEMPRE desde la hora de origen (no acumulativo).
 */
export function shiftZone(d: Date, fromTz: string, toTz: string): Date {
  return toZonedTime(fromZonedTime(d, fromTz), toTz)
}

/** Formatea una hora como "12:00 PM" (12h, mayúsculas). */
export function format12h(d: Date): string {
  const h = d.getHours()
  const min = d.getMinutes()
  const ampm = h >= 12 ? 'PM' : 'AM'
  const h12 = h % 12 || 12
  return `${pad2(h12)}:${pad2(min)} ${ampm}`
}

/**
 * Formatea la hora de subasta (wall-clock del yard) como
 * "8 jul 2026 · 12:00 PM (America/Chicago)". Acepta también fechas date-only
 * ("YYYY-MM-DD"), en cuyo caso muestra sólo la fecha, sin hora ni zona.
 */
export function formatAuction(
  iso: string | null | undefined,
  yardTz: string | null | undefined,
  opts: { withZone?: boolean } = {},
): string {
  if (!iso) {
    return '—'
  }
  const { withZone = true } = opts

  const dt = parseWallClock(iso)
  if (dt) {
    const datePart = format(dt, 'd MMM yyyy', { locale: es })
    const zonePart = withZone && yardTz ? ` (${yardTz})` : ''
    return `${datePart} · ${format12h(dt)}${zonePart}`
  }

  const dateOnly = parseDateOnly(iso)
  if (dateOnly) {
    return format(dateOnly, 'd MMM yyyy', { locale: es })
  }

  return '—'
}
