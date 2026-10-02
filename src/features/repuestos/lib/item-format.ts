/**
 * Cómo se escribe el valor de un campo de un repuesto: el mismo texto en la hoja
 * de pedidos, en la hoja del proyecto y en el drawer. Puro y sin React.
 */

import { fmtDate } from '@/lib/dates'
import type { ItemFieldDef, ItemFieldValue } from './item-fields'
import type { SelectOption } from '../types'

const MONEY = new Intl.NumberFormat('es-BO', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** Un monto con dos decimales y sin símbolo: `price` no dice en qué moneda está (B9/B10). */
export function formatMoney(n: number): string {
  return MONEY.format(n)
}

/** El texto de la opción elegida, o `null` si no hay ninguna (o ya no está). */
export function optionLabel(
  options: readonly SelectOption[],
  value: ItemFieldValue,
): string | null {
  if (typeof value !== 'string') {
    return null
  }
  return options.find((o) => o.value === value)?.label ?? null
}

/** El texto a dibujar para un valor; `null` cuando no hay nada cargado. */
export function formatFieldValue(
  def: ItemFieldDef,
  value: ItemFieldValue,
  options: readonly SelectOption[],
): string | null {
  if (value == null || value === '') {
    return null
  }
  switch (def.kind) {
    case 'money':
      return formatMoney(Number(value))
    case 'date':
      return fmtDate(String(value))
    case 'select':
      return optionLabel(options, value)
    case 'integer':
    case 'text':
      return String(value)
  }
}
