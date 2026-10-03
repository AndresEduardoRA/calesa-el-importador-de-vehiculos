import type { FieldDef, ItemFieldValue } from '../../lib/item-fields'
import type { SelectOption } from '../../types'
import type { CellVariant } from './cell-styles'

/**
 * Lo que comparten las celdas editables (texto, número, selector, moneda): las
 * de un repuesto y, desde B7, las de una compra o un pago.
 */
export interface FieldCellProps {
  def: FieldDef
  value: ItemFieldValue
  options: readonly SelectOption[]
  variant: CellVariant
  /** Guarda un valor **ya validado y distinto del actual**. */
  onSave: (value: ItemFieldValue) => void
  /** Avisa que lo tecleado no es válido; no se guarda nada. */
  onInvalid: (message: string) => void
}
