import type { ItemFieldDef, ItemFieldValue } from '../../lib/item-fields'
import type { SelectOption } from '../../types'
import type { CellVariant } from './cell-styles'

/** Lo que comparten las celdas editables de un repuesto (texto, número, selector). */
export interface FieldCellProps {
  def: ItemFieldDef
  value: ItemFieldValue
  options: readonly SelectOption[]
  variant: CellVariant
  /** Guarda un valor **ya validado y distinto del actual**. */
  onSave: (value: ItemFieldValue) => void
  /** Avisa que lo tecleado no es válido; no se guarda nada. */
  onInvalid: (message: string) => void
}
