'use client'

import { formatFieldValue } from '../../lib/item-format'
import { CURRENCY_OPTIONS } from '../../lib/money'
import type { FieldCellProps } from './cell-props'
import { EMPTY_MARK, READ_ONLY, type CellVariant } from './cell-styles'
import { NumberFieldCell } from './number-field-cell'
import { SelectFieldCell } from './select-field-cell'
import { TextFieldCell } from './text-field-cell'

export interface ItemFieldCellProps extends FieldCellProps {
  /** Sin `parts.project.write` la celda es sólo lectura: no se enfoca ni se abre. */
  editable: boolean
  /** Su lugar en la hoja, para que Tab/Enter/flechas sepan adónde ir. */
  nav?: { row: number; col: number }
}

/** Un valor sin editar: el mismo texto que la celda, sin botón. */
function ReadOnlyValue({
  text,
  variant,
}: {
  text: string | null
  variant: CellVariant
}) {
  return (
    <span className={READ_ONLY[variant]}>
      {text ?? <span className={EMPTY_MARK}>—</span>}
    </span>
  )
}

/**
 * Una celda de un repuesto, del tipo que pida su campo: texto o fecha, número
 * (XCell), selector. La usan la hoja del proyecto (variante `cell`) y el drawer
 * (variante `field`), así que se editan igual en los dos lados.
 *
 * El envoltorio `[data-cell]` lleva el campo y, en la hoja, su fila y columna:
 * es lo que el contenedor de la tabla lee para mover el foco.
 */
export function ItemFieldCell({ editable, nav, ...cell }: ItemFieldCellProps) {
  const { def, value, variant } = cell
  // La moneda tiene dos opciones fijas, no un catálogo: el selector las trae.
  const options = def.kind === 'currency' ? CURRENCY_OPTIONS : cell.options

  if (!editable) {
    return (
      <ReadOnlyValue
        text={formatFieldValue(def, value, options)}
        variant={variant}
      />
    )
  }

  const inner =
    def.kind === 'money' || def.kind === 'integer' ? (
      <NumberFieldCell {...cell} />
    ) : def.kind === 'select' || def.kind === 'currency' ? (
      <SelectFieldCell {...cell} options={options} />
    ) : (
      <TextFieldCell {...cell} />
    )

  return (
    <div
      data-cell
      data-field={def.key}
      {...(nav ? { 'data-row': nav.row, 'data-col': nav.col } : {})}
    >
      {inner}
    </div>
  )
}
