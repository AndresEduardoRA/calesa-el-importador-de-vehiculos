'use client'

import { XCell } from '@/components/ui/x-cell'
import { coerceItemFieldValue } from '../../lib/item-fields'
import { formatMoney } from '../../lib/item-format'
import type { FieldCellProps } from './cell-props'

/**
 * La cantidad y el precio: el núcleo de `XCell` (`src/components/ui/x-cell.tsx`),
 * el mismo de los cotizadores, donde la celda es un número. Se usa en su modo de
 * hoja: `compact` en la tabla, sin símbolo de moneda (el precio no dice en cuál
 * está), el precio vacío se ve `—` (no `0`: un 0 es un valor) y borrar el número
 * lo deja sin valor; teclear una cifra con la celda enfocada abre el editor.
 *
 * `XCell` ya confirma con Enter o al salir y cancela con Esc: acá sólo se valida
 * (`coerceItemFieldValue`, la misma validación que repite la server action) y se
 * descarta lo que no cambió.
 */
export function NumberFieldCell({
  def,
  value,
  variant,
  onSave,
  onInvalid,
}: FieldCellProps) {
  const isMoney = def.kind === 'money'
  const current = typeof value === 'number' ? value : null

  function handleChange(n: number) {
    const result = coerceItemFieldValue(def, n)
    if (!result.ok) {
      onInvalid(result.error)
      return
    }
    if (result.value !== current) {
      onSave(result.value)
    }
  }

  return (
    // Esc cancela la celda (XCell ya lo hace); acá se evita además que suba al
    // drawer, que también cierra con Esc: lo que se cancela es la celda, no el
    // drawer (las celdas de texto y de selector hacen lo mismo).
    <div
      onKeyDown={(e) => {
        if (e.key === 'Escape' && e.target instanceof HTMLInputElement) {
          e.stopPropagation()
        }
      }}
    >
      <XCell
        value={current ?? 0}
        empty={current == null}
        format={isMoney ? 'usd' : 'raw'}
        {...(isMoney ? { formatDisplay: formatMoney } : {})}
        {...(isMoney && !def.required
          ? {
              onClear: () => {
                if (current != null) {
                  onSave(null)
                }
              },
            }
          : {})}
        onChange={handleChange}
        inputStep={isMoney ? 0.01 : 1}
        compact={variant === 'cell'}
        typeToEdit
      />
    </div>
  )
}
