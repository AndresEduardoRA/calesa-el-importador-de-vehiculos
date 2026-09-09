import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import { boliviaToday } from '@/lib/dates'

export interface BoliviaMonth {
  /** `'YYYY-MM'` del mes. */
  month: string
  /** `'YYYY-MM-01'` — inclusivo. */
  monthStart: string
  /** Primer día del mes siguiente — **exclusivo**. */
  nextMonthStart: string
}

/**
 * Corre un `'YYYY-MM'` `delta` meses (negativo hacia atrás).
 *
 * Aritmética de enteros sobre el string y NO `Date`: meter un `Date` acá
 * reintroduciría la zona del **servidor**, que es justamente lo que estos
 * helpers existen para esquivar. `Math.floor` sobre el índice absoluto de mes
 * resuelve diciembre y los saltos de año en los dos sentidos sin casos a mano.
 */
export function shiftMonth(month: string, delta: number): string {
  const year = Number(month.slice(0, 4))
  const monthNumber = Number(month.slice(5, 7))
  const index = year * 12 + (monthNumber - 1) + delta
  const nextYear = Math.floor(index / 12)
  const nextMonth = index - nextYear * 12 + 1
  return `${nextYear}-${String(nextMonth).padStart(2, '0')}`
}

/**
 * Rango `[monthStart, nextMonthStart)` de un `'YYYY-MM'` cualquiera.
 *
 * El rango se compara contra columnas `date` (`sales.sale_date`,
 * `vehicle_expenses.expense_date`, `vehicle_payments.payment_date`), así que
 * quedarse en el terreno de los strings es exacto: no hay instante que
 * convertir ni zona que aplicar, solo días de calendario. El único punto donde
 * la zona importa es decidir *cuál* es hoy, y eso lo resuelve `boliviaToday()`
 * en `currentBoliviaMonth()`.
 */
export function boliviaMonthRange(month: string): BoliviaMonth {
  return {
    month,
    monthStart: `${month}-01`,
    nextMonthStart: `${shiftMonth(month, 1)}-01`,
  }
}

/** El mes en curso en La Paz, como strings `YYYY-MM-DD`. */
export function currentBoliviaMonth(): BoliviaMonth {
  return boliviaMonthRange(boliviaToday().slice(0, 7))
}

/**
 * Los últimos `count` meses **terminando** en `month` (inclusive), del más
 * viejo al más nuevo. Para series de N meses hacia atrás.
 */
export function monthsEndingAt(month: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) =>
    shiftMonth(month, i - (count - 1)),
  )
}

/**
 * `'2026-08'` → `'agosto 2026'`. Recibe un `month` ya resuelto en hora Bolivia
 * — acá solo se le da formato, así que no hace falta volver a pasar por la zona.
 */
export function monthLabel(month: string): string {
  const year = Number(month.slice(0, 4))
  const monthNumber = Number(month.slice(5, 7))
  return format(new Date(year, monthNumber - 1, 1), 'LLLL yyyy', { locale: es })
}

/** `'2026-08'` → `'ago'`. Etiqueta corta para el eje de una serie mensual. */
export function shortMonthLabel(month: string): string {
  const year = Number(month.slice(0, 4))
  const monthNumber = Number(month.slice(5, 7))
  return format(new Date(year, monthNumber - 1, 1), 'LLL', { locale: es })
}
