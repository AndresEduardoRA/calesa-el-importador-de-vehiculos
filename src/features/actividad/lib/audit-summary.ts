import type { AuditLog } from '@/types/database'
import { fieldLabel } from './field-labels'

type SummarizableRow = Pick<AuditLog, 'action' | 'old_data' | 'new_data'>

const IDENTIFYING_KEYS = [
  'name',
  'full_name',
  'lot',
  'concept',
  'summary',
  'title',
  'handle',
  'label',
]

/**
 * Nombres de campo que cambiaron entre `old_data` y `new_data`. Solo tiene
 * sentido para un `*_updated` con ambos lados presentes — un `create`/`delete`
 * no tiene "antes" o "después" con qué comparar.
 */
export function changedKeys(row: SummarizableRow): string[] {
  if (!row.action.endsWith('_updated') || !row.old_data || !row.new_data) {
    return []
  }
  const nd = row.new_data
  const od = row.old_data
  return Object.keys(nd).filter(
    (k) => JSON.stringify(nd[k]) !== JSON.stringify(od[k]),
  )
}

/**
 * Resumen de una fila de auditoría (mismo algoritmo que la versión original
 * en `actividad/page.tsx`, ver README): prioriza los campos que cambiaron,
 * después una clave "identificadora" conocida, y por último las primeras
 * claves del objeto — todas pasadas por `fieldLabel()` para salir en
 * español.
 */
export function summarize(row: SummarizableRow): string {
  const changed = changedKeys(row)
  if (changed.length > 0) {
    return changed.slice(0, 4).map(fieldLabel).join(', ')
  }

  const data = row.new_data ?? row.old_data
  if (!data) {
    return '—'
  }

  const idKey = IDENTIFYING_KEYS.find((k) => data[k] != null)
  if (idKey) {
    return String(data[idKey])
  }

  return Object.keys(data).slice(0, 3).map(fieldLabel).join(', ') || '—'
}
