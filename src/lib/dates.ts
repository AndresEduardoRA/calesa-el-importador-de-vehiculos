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
 * Formats a date as "02 jul" — sin año.
 *
 * Para etiquetas donde el año no cabe y no aporta: el meta de cada nodo del
 * recorrido logístico (12 nodos en una fila) y cualquier lista donde la fecha
 * es una referencia rápida, no el dato. Cuando el año importa, `fmtDate`.
 */
export function fmtDayMonth(iso: string | null | undefined): string {
  if (!iso) {
    return '—'
  }

  const date = parseMaybeDate(iso)

  if (isNaN(date.getTime())) {
    return '—'
  }

  return formatInTimeZone(date, TZ, 'dd MMM', { locale: es })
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

/**
 * Fecha de HOY en Bolivia ("YYYY-MM-DD"). Para defaults de columnas `date`:
 * `new Date().toISOString().slice(0,10)` daría el día UTC (equivocado cerca de
 * medianoche al operar en UTC-4).
 */
export function boliviaToday(): string {
  return formatInTimeZone(new Date(), TZ, 'yyyy-MM-dd')
}

/**
 * Clave de calendario en Bolivia ("YYYY-MM-DD") de un instante UTC. Para
 * ubicar un evento en la celda correcta de una grilla mes/semana/día — un
 * evento a las 23:00 hora de Bolivia no debe caer en el día siguiente.
 */
export function boliviaDateKey(iso: string): string {
  return formatInTimeZone(new Date(iso), TZ, 'yyyy-MM-dd')
}

/**
 * Instante ISO → valor para `<input type="datetime-local">` en hora de Bolivia.
 * Reemplaza a los getters locales (`getHours()`…) que dependían de la zona del
 * navegador.
 */
export function instantToLocalInput(iso: string | null | undefined): string {
  if (!iso) {
    return ''
  }
  const d = new Date(iso)
  return isNaN(d.getTime()) ? '' : formatInTimeZone(d, TZ, "yyyy-MM-dd'T'HH:mm")
}

/* ───────────────────────────────────────────────────────────────────────────
   Zona horaria de subastas (yard) — INSTANTE UTC real
   ---------------------------------------------------------------------------
   `auction_end_at` es un INSTANTE absoluto (timestamptz). El scraper lo computa
   combinando la hora de pared del yard con `yard_time_zone` (ver copart/parse).
   Para MOSTRARLO se convierte al vuelo con `formatInTimeZone` a la zona del yard
   (`yard_time_zone`) y/o a Bolivia (America/La_Paz). `auction_date` es sólo una
   etiqueta de calendario (fecha del yard, "YYYY-MM-DD"). Usar SIEMPRE zonas
   IANA, nunca abreviaturas (CDT/CST) ni offsets manuales.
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

/**
 * Convierte un instante UTC a la hora de pared de `tz` (Date cuyos componentes
 * LOCALES representan el reloj de esa zona). Para alimentar el DateTimePicker.
 */
export function instantToZonedInput(iso: string, tz: string): Date | null {
  const d = new Date(iso)
  return isNaN(d.getTime()) ? null : toZonedTime(d, tz)
}

/**
 * Inversa de `instantToZonedInput`: toma la hora de pared editada en `tz`
 * (Date con componentes locales) y devuelve el instante UTC absoluto.
 */
export function zonedInputToInstant(d: Date, tz: string): Date {
  return fromZonedTime(d, tz)
}

/**
 * Ancla una fecha de calendario ("YYYY-MM-DD", de un <input type="date">) a
 * medianoche de Bolivia, como el instante UTC real — para escribir en una
 * columna timestamptz que solo captura el día, nunca hora real (ver
 * docs/DECISIONES.md). `null` pasa a través.
 */
export function boliviaMidnightISO(dateOnly: string | null): string | null {
  const d = parseDateOnly(dateOnly)
  return d ? zonedInputToInstant(d, TZ).toISOString() : null
}

/** Formatea una hora como "12:00 PM" (12h, mayúsculas). */
export function format12h(d: Date): string {
  const h = d.getHours()
  const min = d.getMinutes()
  const ampm = h >= 12 ? 'PM' : 'AM'
  const h12 = h % 12 || 12
  return `${pad2(h12)}:${pad2(min)} ${ampm}`
}

const isDateOnly = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v.trim())

/**
 * Formatea un INSTANTE ISO (timestamptz) en una zona IANA:
 * "8 jul 2026 · 12:00 PM". Acepta también fechas date-only ("YYYY-MM-DD"),
 * en cuyo caso muestra sólo la fecha, sin hora ni zona.
 */
export function formatAuctionInstant(
  iso: string | null | undefined,
  tz: string,
  opts: { withZone?: boolean } = {},
): string {
  if (!iso) {
    return '—'
  }
  if (isDateOnly(iso)) {
    const d = parseDateOnly(iso)
    return d ? format(d, 'd MMM yyyy', { locale: es }) : '—'
  }
  const d = new Date(iso)
  if (isNaN(d.getTime())) {
    return '—'
  }
  const zoned = toZonedTime(d, tz)
  const zonePart = opts.withZone ? ` (${tz})` : ''
  return `${format(zoned, 'd MMM yyyy', { locale: es })} · ${format12h(zoned)}${zonePart}`
}

export interface AuctionZoneTimes {
  yard: string
  bolivia: string
}

/**
 * Instante de subasta expresado en DOS zonas: la del yard y Bolivia
 * (America/La_Paz). `style`: "long" = "8 jul 2026 · 12:00 PM"; "short" =
 * "08 jul 20:00" (24h, para chips). Devuelve null si `iso` no es un instante
 * válido (date-only o vacío).
 */
export function auctionZoneTimes(
  iso: string | null | undefined,
  yardTz: string | null | undefined,
  style: 'long' | 'short' = 'long',
): AuctionZoneTimes | null {
  if (!iso || isDateOnly(iso)) {
    return null
  }
  const d = new Date(iso)
  if (isNaN(d.getTime())) {
    return null
  }
  return {
    yard: zonedLine(d, yardTz || DEFAULT_YARD_TZ, style),
    bolivia: zonedLine(d, TZ, style),
  }
}

/** Zona de Bolivia (UTC-4, sin horario de verano), para mostrar al usuario. */
export const BOLIVIA_TZ = TZ

/**
 * Fin de subasta en hora de Bolivia (America/La_Paz), la única que se muestra.
 * Devuelve null si `iso` no es un instante válido (vacío, date-only), para que
 * quien llama muestre sólo la fecha o "—".
 */
export function auctionBoliviaTime(
  iso: string | null | undefined,
  style: 'long' | 'short' = 'long',
): string | null {
  if (!iso || isDateOnly(iso)) {
    return null
  }
  const d = new Date(iso)
  return isNaN(d.getTime()) ? null : zonedLine(d, TZ, style)
}

function zonedLine(d: Date, z: string, style: 'long' | 'short'): string {
  const zoned = toZonedTime(d, z)
  return style === 'short'
    ? `${format(zoned, 'dd MMM', { locale: es })} ${pad2(zoned.getHours())}:${pad2(zoned.getMinutes())}`
    : `${format(zoned, 'd MMM yyyy', { locale: es })} · ${format12h(zoned)}`
}
