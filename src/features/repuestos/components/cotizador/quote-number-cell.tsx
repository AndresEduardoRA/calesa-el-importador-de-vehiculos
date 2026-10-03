'use client'

import { XCell } from '@/components/ui/x-cell'
import { formatMoney } from '../../lib/item-format'
import { roundAmount } from '../../quote/lib/quote-lines'

/**
 * Una celda de monto de la hoja del cotizador: el `XCell` de los cotizadores (compacto,
 * con dos decimales y sin símbolo: la moneda va en el encabezado de la hoja). Sirve para
 * el costo y para la logística y la caja, que muestran lo **sugerido** y se pueden pisar.
 *
 *  · `suggested` es lo que da la tabla de la foto; si `value` es otra cosa, la celda queda
 *    «modificada»: anillo, el botón «Volver al sugerido» y el texto «modificado · sugerido
 *    N» debajo.
 *  · Sin valor (`value` nulo) la celda dice `emptyLabel` («pide el monto»), no un cero: un
 *    cero es un valor.
 *  · Borrar el número (dejarlo vacío) vuelve a lo sugerido; sin sugerencia, lo deja vacío.
 *
 * `nav` la hace parte de la grilla de teclado (`data-cell`): Tab y Enter avanzan, Esc
 * cancela la edición (`XCell`), y el foco cae en su botón.
 */
export function QuoteNumberCell({
  ariaLabel,
  nav,
  value,
  suggested = null,
  emptyLabel,
  onChange,
  onClear,
}: {
  ariaLabel: string
  nav: { row: number; col: number }
  value: number | null
  /** Lo que da la tabla; `null` = no hay sugerencia (se escribe o se pide). */
  suggested?: number | null
  emptyLabel?: string
  onChange: (n: number) => void
  /** Vacía la celda: vuelve a lo sugerido (o a «pide el monto»). */
  onClear: () => void
}) {
  const modified = value != null && suggested != null && value !== suggested
  return (
    <div
      data-cell
      data-row={nav.row}
      data-col={nav.col}
      role="group"
      aria-label={ariaLabel}
      className="space-y-0.5"
    >
      <XCell
        compact
        typeToEdit
        value={value ?? 0}
        empty={value == null}
        {...(emptyLabel != null ? { emptyLabel } : {})}
        formatDisplay={formatMoney}
        inputStep={0.01}
        {...(suggested != null ? { defaultValue: suggested } : {})}
        revertTitle="Volver al sugerido"
        onChange={(n) => onChange(roundAmount(n))}
        onClear={onClear}
        onRevert={onClear}
      />
      {modified && (
        <span
          data-modified
          className="block px-1 text-right text-[10.5px] leading-none text-(--color-copper-ink)"
        >
          modificado · sugerido {formatMoney(suggested)}
        </span>
      )}
    </div>
  )
}
