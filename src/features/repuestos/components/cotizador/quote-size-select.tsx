'use client'

import { formatMoney } from '../../lib/item-format'

/**
 * Los tamaños de caja estándar (20, 40, 50…), para una pieza cuyo tipo **no tiene caja**.
 * Elegir uno escribe ese monto como caja de la línea (queda «modificado» respecto de la
 * nada sugerida, y se puede cambiar o borrar en la celda de al lado). Sin tamaños en la
 * moneda de la cotización no se dibuja: la caja se escribe.
 */
export function QuoteSizeSelect({
  ariaLabel,
  nav,
  sizes,
  current,
  onPick,
}: {
  ariaLabel: string
  nav: { row: number; col: number }
  sizes: readonly number[]
  /** La caja que tiene la línea ahora, para marcar el tamaño si coincide con uno. */
  current: number | null
  onPick: (size: number) => void
}) {
  if (sizes.length === 0) {
    return null
  }
  const value =
    current != null && sizes.includes(current) ? String(current) : ''
  return (
    <div data-cell data-row={nav.row} data-col={nav.col}>
      <select
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => {
          if (e.target.value !== '') {
            onPick(Number(e.target.value))
          }
        }}
        className="h-7 w-full rounded-md border border-(--color-line) bg-(--color-surface) px-1.5 text-[11.5px] text-(--color-ink-soft) outline-none hover:border-(--color-copper) focus-visible:border-(--color-copper) focus-visible:ring-1 focus-visible:ring-(--color-copper)"
      >
        <option value="">Tamaño estándar…</option>
        {sizes.map((size) => (
          <option key={size} value={size}>
            {formatMoney(size)}
          </option>
        ))}
      </select>
    </div>
  )
}
