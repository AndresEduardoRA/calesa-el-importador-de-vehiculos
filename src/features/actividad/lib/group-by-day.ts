import { formatInTimeZone } from 'date-fns-tz'
import { es } from 'date-fns/locale'
import {
  boliviaDateKey,
  boliviaToday,
  parseDateOnly,
  serializeDateOnly,
} from '@/lib/dates'

const TZ = 'America/La_Paz'

export interface AuditDayGroup<T> {
  /** "YYYY-MM-DD" en hora de Bolivia. */
  key: string
  label: string
  count: number
  rows: T[]
}

function capitalize(s: string): string {
  return s.length ? s.charAt(0).toUpperCase() + s.slice(1) : s
}

function yesterdayKeyOf(dateKey: string): string {
  const d = parseDateOnly(dateKey)
  if (!d) {
    return dateKey
  }
  d.setDate(d.getDate() - 1)
  return serializeDateOnly(d)
}

function longDateLabel(dateKey: string): string {
  return capitalize(
    formatInTimeZone(
      new Date(`${dateKey}T12:00:00`),
      TZ,
      "EEEE d 'de' MMMM 'de' yyyy",
      {
        locale: es,
      },
    ),
  )
}

/** "Hoy" / "Ayer" / fecha larga en español, para la cabecera de cada grupo. */
export function dayLabel(dateKey: string): string {
  const today = boliviaToday()
  if (dateKey === today) {
    return 'Hoy'
  }
  if (dateKey === yesterdayKeyOf(today)) {
    return 'Ayer'
  }
  return longDateLabel(dateKey)
}

/**
 * Agrupa filas de auditoría por día calendario en Bolivia. Asume las filas
 * ya vienen ordenadas por `created_at` descendente (como las devuelve la
 * query) — un `Map` preserva el orden de inserción, así que los grupos salen
 * en el mismo orden sin necesidad de volver a ordenar.
 */
export function groupAuditLogsByDay<T extends { created_at: string }>(
  rows: T[],
): AuditDayGroup<T>[] {
  const byKey = new Map<string, T[]>()
  for (const row of rows) {
    const key = boliviaDateKey(row.created_at)
    const list = byKey.get(key)
    if (list) {
      list.push(row)
    } else {
      byKey.set(key, [row])
    }
  }
  return Array.from(byKey.entries()).map(([key, groupRows]) => ({
    key,
    label: dayLabel(key),
    count: groupRows.length,
    rows: groupRows,
  }))
}
