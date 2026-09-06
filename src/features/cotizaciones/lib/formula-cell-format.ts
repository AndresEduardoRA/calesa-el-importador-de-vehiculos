import type { FormulaRowFormat } from '@/features/configuracion/lib/quote-formula-rows'

/**
 * Formateo de celdas de la grilla estilo planilla. Movido tal cual desde el
 * viejo `formula-editor.tsx` (mismas dos funciones, mismo comentario sobre el
 * redondeo de presentación) — ahora lo comparten `formula-grid-table.tsx` y
 * `formula-detail-panel.tsx`, así que no podían seguir viviendo privadas
 * dentro de un componente que ya no existe.
 */

export function toCellInputValue(n: number, format: FormulaRowFormat): string {
  // Redondeo sólo de PRESENTACIÓN: `0.1494 * 100` es `14.940000000000001` en
  // punto flotante — el valor guardado no cambia, sólo lo que se ve en el
  // input mientras no se toca.
  return format === 'pct'
    ? String(Math.round(n * 100 * 1e6) / 1e6)
    : String(Math.round(n * 1e6) / 1e6)
}

export function fromCellInputValue(
  s: string,
  format: FormulaRowFormat,
): number | null {
  const n = Number(s)
  if (!Number.isFinite(n)) {
    return null
  }
  return format === 'pct' ? n / 100 : n
}

/** Porcentaje corto para la grilla y las cuentas narradas: lo comparten
 * `formula-grid-table.tsx`, `formula-detail-panel.tsx` y
 * `lib/quote-total-derivation.ts`. */
export function fmtCellPercent(n: number): string {
  return `${(n * 100).toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}%`
}
