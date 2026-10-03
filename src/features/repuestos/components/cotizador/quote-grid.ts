/**
 * Las columnas de teclado de la hoja del cotizador (`data-col`). Son las **celdas que se
 * enfocan**, no las columnas que se ven: el tipo de pieza y el tamaño estándar viven dentro
 * de la celda «Tamaño de caja», pero son paradas propias de Tab. Un tamaño estándar sólo
 * existe cuando el tipo no tiene caja; sin él, Tab salta de la caja a la fila siguiente.
 */
export const QUOTE_COL = {
  description: 0,
  cost: 1,
  logistics: 2,
  type: 3,
  box: 4,
  size: 5,
} as const

export const QUOTE_COL_COUNT = 6

/** Lo que se puede enfocar dentro de una celda de la hoja. */
export const QUOTE_FOCUS_SELECTOR = 'button, select, input'

/** Las clases de la celda `td` de un monto calculado (sólo lectura). */
export const COMPUTED_TD =
  'w-24 min-w-24 px-2 py-1 text-right align-top font-mono text-[12.5px] tabular-nums text-(--color-ink)'

/** El contenido de esa celda, a la altura de las celdas editables de su fila (`h-8`). */
export const COMPUTED_INNER = 'flex h-8 items-center justify-end'
