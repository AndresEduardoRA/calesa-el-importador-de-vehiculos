import { primaryBlockedReason } from './admin-alert-display'
import type { AdminAlertRow } from '@/features/dashboard/queries/admin-operations'

export interface CountBucket {
  label: string
  count: number
  /** Ancho relativo al bucket más grande, 0-100. */
  widthPct: number
}

const AGE_BUCKETS: { label: string; test: (days: number) => boolean }[] = [
  { label: '≤ 7 días', test: (d) => d <= 7 },
  { label: '8 – 15 días', test: (d) => d > 7 && d <= 15 },
  { label: '16 – 30 días', test: (d) => d > 15 && d <= 30 },
  { label: '+ 30 días', test: (d) => d > 30 },
]

/**
 * Distribución de antigüedad de las filas bloqueadas, en cuatro rangos fijos.
 * Deliberadamente **no** usa `staleThreshold` (que varía por estado): es una
 * lectura cruda de días en el estado actual, no una comparación contra el
 * límite de cada uno — esa comparación ya la hace la señal `stale`.
 */
export function buildAgeBuckets(rows: AdminAlertRow[]): CountBucket[] {
  const counts = AGE_BUCKETS.map(
    (b) => rows.filter((r) => b.test(r.daysInState)).length,
  )
  const max = Math.max(1, ...counts)
  return AGE_BUCKETS.map((bucket, i) => ({
    label: bucket.label,
    count: counts[i] ?? 0,
    widthPct: Math.round(((counts[i] ?? 0) / max) * 100),
  }))
}

/** Filas bloqueadas, de la más antigua a la más nueva. */
export function sortByAgeDesc(rows: AdminAlertRow[]): AdminAlertRow[] {
  return [...rows].sort(
    (a, b) => b.daysInState - a.daysInState || a.lot.localeCompare(b.lot),
  )
}

/**
 * Cuenta vehículos por `primaryBlockedReason`, no documentos: si a uno le
 * faltan dos papeles, cuenta una sola vez, en el primero. Filas sin motivo de
 * bloqueo (sin `blockedReasons`) no aportan a ningún bucket.
 */
export function buildDocumentBuckets(rows: AdminAlertRow[]): CountBucket[] {
  const byDoc = new Map<string, number>()
  for (const row of rows) {
    const doc = primaryBlockedReason(row)
    if (doc == null) {
      continue
    }
    byDoc.set(doc, (byDoc.get(doc) ?? 0) + 1)
  }
  const entries = [...byDoc.entries()].sort((a, b) => b[1] - a[1])
  const max = Math.max(1, ...entries.map(([, count]) => count))
  return entries.map(([label, count]) => ({
    label,
    count,
    widthPct: Math.round((count / max) * 100),
  }))
}

/** Filas bloqueadas, agrupadas por motivo y, dentro de cada uno, de la más antigua a la más nueva. */
export function sortByDocumentThenAge(rows: AdminAlertRow[]): AdminAlertRow[] {
  return [...rows].sort((a, b) => {
    const docA = primaryBlockedReason(a) ?? ''
    const docB = primaryBlockedReason(b) ?? ''
    return docA.localeCompare(docB) || b.daysInState - a.daysInState
  })
}
