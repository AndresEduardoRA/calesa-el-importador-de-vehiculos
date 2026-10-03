'use client'

import { XCell } from '@/components/ui/x-cell'

const NUMBER = new Intl.NumberFormat('es-BO', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/**
 * Un número de la configuración del cotizador de repuestos: el núcleo de `XCell`
 * (`src/components/ui/x-cell.tsx`), el mismo de los cotizadores y de la hoja de
 * repuestos, en su modo de tabla (`compact`, sin símbolo de moneda: la moneda tiene
 * su propia celda en la fila). Enter o salir de la celda confirman, Esc cancela, y
 * teclear una cifra con la celda enfocada abre el editor.
 *
 * `onCommit` se llama sólo si el número cambió: `XCell` confirma también un valor
 * igual al que tenía. `group` le pone nombre accesible a la celda (el nombre de la
 * columna), porque `XCell` no tiene `aria-label` visible en modo tabla.
 */
export function ConfigNumberCell({
  group,
  value,
  empty = false,
  decimals = 2,
  format = 'raw',
  onCommit,
}: {
  group: string
  value: number
  empty?: boolean
  /** Sólo para `format="raw"`: cuántos decimales se ven. */
  decimals?: number
  format?: 'raw' | 'pct'
  onCommit: (n: number) => void
}) {
  return (
    <div role="group" aria-label={group}>
      <XCell
        value={value}
        empty={empty}
        format={format}
        {...(format === 'raw'
          ? {
              formatDisplay: (n: number) =>
                decimals === 2
                  ? NUMBER.format(n)
                  : new Intl.NumberFormat('es-BO', {
                      minimumFractionDigits: decimals,
                      maximumFractionDigits: decimals,
                    }).format(n),
            }
          : {})}
        inputStep={format === 'pct' ? 0.001 : 0.01}
        compact
        typeToEdit
        onChange={(n) => {
          if (empty || n !== value) {
            onCommit(n)
          }
        }}
      />
    </div>
  )
}
