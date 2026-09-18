import type {
  ColumnId,
  QuoteCardColumn,
} from '@/features/share/quote-card-definition'

/**
 * `colSpan` nunca se escribe en la definición (docs/plantillas-cotizacion.md
 * §3.1/§8.3): se calcula contando posiciones en `definition.columns`. Un id
 * de columna desconocido (definición inconsistente) degrada a 1 en vez de
 * lanzar (§9.3).
 */
export function resolveColSpan(
  columns: QuoteCardColumn[],
  span: [ColumnId, ColumnId] | 'all',
): number {
  if (span === 'all') {
    return columns.length
  }
  const [fromId, toId] = span
  const fromIdx = columns.findIndex((c) => c.id === fromId)
  const toIdx = columns.findIndex((c) => c.id === toId)
  if (fromIdx === -1 || toIdx === -1) {
    return 1
  }
  return Math.abs(toIdx - fromIdx) + 1
}

/** `item${Columna}`, ej. 'label' → 'itemLabel'. Convención fija de la semilla
 *  v1 (ver `supabase/migrations/20260917190000_…sql`, cabecera). */
export function itemRoleStyleId(columnId: string): string {
  return `item${columnId.charAt(0).toUpperCase()}${columnId.slice(1)}`
}
