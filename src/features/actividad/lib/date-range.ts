import { startOfDay, subDays } from 'date-fns'
import { fromZonedTime, toZonedTime } from 'date-fns-tz'

// Mismo criterio de zona que `src/lib/dates.ts` (Bolivia, sin DST).
const TZ = 'America/La_Paz'

export type DateRangeKey = 'hoy' | '7d' | '30d'

export const DATE_RANGE_OPTIONS: { value: DateRangeKey; label: string }[] = [
  { value: 'hoy', label: 'Hoy' },
  { value: '7d', label: 'Últimos 7 días' },
  { value: '30d', label: 'Últimos 30 días' },
]

function isDateRangeKey(v: string | undefined): v is DateRangeKey {
  return v === 'hoy' || v === '7d' || v === '30d'
}

/**
 * Inicio del rango solicitado ("hoy" a las 00:00 hora de Bolivia, "7d"/"30d"
 * incluyendo el día de hoy) como ISO UTC, para `.gte('created_at', …)`.
 * `undefined` = sin filtro (default de la pantalla: "todo").
 *
 * Mismo round-trip de `toZonedTime`/`fromZonedTime` que `instantToZonedInput`/
 * `zonedInputToInstant` en `src/lib/dates.ts`: `toZonedTime` da un `Date` cuyos
 * componentes LOCALES son el reloj de Bolivia, así que `startOfDay`/`subDays`
 * (que operan sobre esos componentes) calculan en hora de Bolivia sin que
 * importe la zona del servidor; `fromZonedTime` vuelve a un instante UTC real.
 */
export function rangoStartISO(rango: string | undefined): string | undefined {
  if (!isDateRangeKey(rango)) {
    return undefined
  }
  const daysBack = { hoy: 0, '7d': 6, '30d': 29 }[rango]
  const zonedNow = toZonedTime(new Date(), TZ)
  const zonedStart = startOfDay(subDays(zonedNow, daysBack))
  return fromZonedTime(zonedStart, TZ).toISOString()
}
