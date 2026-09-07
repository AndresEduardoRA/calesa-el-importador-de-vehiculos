import type { FormulaVersionHistoryRow } from '@/features/cotizaciones/queries/formula-versions'

/**
 * Compartido entre `formula-history-list.tsx` y `formulas-admin.tsx` (la
 * barra de estado usa el mismo rótulo/badge que la fila del historial que
 * está seleccionada) — un solo lugar para no desincronizar el texto.
 */
export const STATUS_LABEL: Record<FormulaVersionHistoryRow['status'], string> =
  {
    draft: 'Borrador',
    published: 'Publicada',
    archived: 'Archivada',
  }

export const STATUS_BADGE: Record<FormulaVersionHistoryRow['status'], string> =
  {
    draft: 'badge badge-copper',
    published: 'badge badge-pine',
    archived: 'badge',
  }
