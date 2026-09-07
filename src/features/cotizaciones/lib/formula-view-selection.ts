import type { FormulaVersionHistoryRow } from '@/features/cotizaciones/queries/formula-versions'

/**
 * Resuelve qué fila del historial debe mostrar la pantalla, dado el modo de
 * vista elegido en `formula-history-list.tsx`. `'draft'` es un sentinel para
 * "modo edición" — no el id de una fila concreta — a propósito: apenas se
 * publica, la fila que era el borrador pasa a `status: 'published'` (mismo
 * id, nunca se crea una fila nueva para eso), así que si la selección
 * guardara ese id la pantalla se congelaría sola justo después de publicar.
 * Con el sentinel, publicar no mueve la selección: se sigue viendo/editando
 * "el borrador" conceptual, exista o no como fila en este instante.
 */
export function resolveViewedRow(
  rows: readonly FormulaVersionHistoryRow[],
  viewMode: string,
): FormulaVersionHistoryRow | null {
  if (viewMode === 'draft') {
    return (
      rows.find((r) => r.status === 'draft') ??
      rows.find((r) => r.status === 'published') ??
      rows[0] ??
      null
    )
  }
  return rows.find((r) => r.id === viewMode) ?? rows[0] ?? null
}
