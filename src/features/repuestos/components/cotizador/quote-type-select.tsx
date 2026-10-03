'use client'

import type { SelectOption } from '../../types'

/**
 * El tipo de pieza de una línea. Elegirlo **sugiere su caja** (si el tipo tiene monto en
 * la foto de la cotización); si no la tiene, la celda de la caja ofrece los tamaños
 * estándar. Es un `<select>` nativo: se escribe la inicial para saltar a una opción y
 * Tab confirma, sin ratón.
 */
export function QuoteTypeSelect({
  ariaLabel,
  nav,
  value,
  options,
  onChange,
}: {
  ariaLabel: string
  nav: { row: number; col: number }
  value: string | null
  options: readonly SelectOption[]
  onChange: (partTypeId: string | null) => void
}) {
  return (
    <div
      data-cell
      data-row={nav.row}
      data-col={nav.col}
      className="min-w-0 flex-1"
    >
      <select
        aria-label={ariaLabel}
        value={value ?? ''}
        onChange={(e) =>
          onChange(e.target.value === '' ? null : e.target.value)
        }
        className="h-8 w-full min-w-24 rounded-md border border-(--color-line) bg-(--color-surface) px-1.5 text-[12px] text-(--color-ink) outline-none hover:border-(--color-copper) focus-visible:border-(--color-copper) focus-visible:ring-1 focus-visible:ring-(--color-copper)"
      >
        <option value="">Sin tipo</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  )
}
