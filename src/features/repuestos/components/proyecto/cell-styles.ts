/**
 * Las clases de las celdas editables, en un solo lugar: la celda de la hoja y el
 * campo del drawer comparten comportamiento y sólo cambian de tamaño.
 */

export type CellVariant = 'cell' | 'field'

const RING =
  'outline-none focus-visible:ring-2 focus-visible:ring-(--color-copper)'

export const VIEW_BUTTON: Record<CellVariant, string> = {
  cell: `block min-h-8 w-full cursor-text rounded-md px-2 py-1 text-left text-[12.5px] leading-snug text-(--color-ink) hover:bg-(--color-surface-2) ${RING}`,
  field: `block min-h-9 w-full cursor-text rounded-md border border-(--color-line) bg-(--color-surface) px-3 py-2 text-left text-sm text-(--color-ink) hover:border-(--color-copper) ${RING}`,
}

export const EDIT_CONTROL: Record<CellVariant, string> = {
  cell: 'h-8 w-full rounded-md border border-(--color-copper) bg-(--color-surface) px-2 text-[12.5px] text-(--color-ink) outline-none ring-1 ring-(--color-copper)',
  field:
    'min-h-9 w-full rounded-md border border-(--color-copper) bg-(--color-surface) px-3 py-2 text-sm text-(--color-ink) outline-none ring-1 ring-(--color-copper)',
}

export const READ_ONLY: Record<CellVariant, string> = {
  cell: 'block min-h-8 px-2 py-1 text-[12.5px] leading-snug text-(--color-ink)',
  field: 'block min-h-9 px-1 py-2 text-sm text-(--color-ink)',
}

export const EMPTY_MARK = 'text-(--color-ink-faint)'
