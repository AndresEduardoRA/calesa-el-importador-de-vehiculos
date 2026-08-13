import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import { boliviaToday } from '@/lib/dates'

export interface BoliviaMonth {
  /** `'YYYY-MM'` del mes en curso en La Paz. */
  month: string
  /** `'YYYY-MM-01'` — inclusivo. */
  monthStart: string
  /** Primer día del mes siguiente — **exclusivo**. */
  nextMonthStart: string
}

/**
 * El mes en curso en hora Bolivia, como strings `YYYY-MM-DD`.
 *
 * El rango se compara contra columnas `date` (`sales.sale_date`), así que
 * quedarse en el terreno de los strings es exacto: no hay instante que
 * convertir ni zona que aplicar, solo días de calendario. El único punto donde
 * la zona importa es decidir *cuál* es hoy, y eso ya lo resuelve
 * `boliviaToday()`.
 *
 * El mes siguiente se calcula con aritmética de enteros y NO con `Date`
 * (ni con `parseDateOnly`, que construye el `Date` con los componentes locales
 * del **servidor**): meter un `Date` acá reintroduciría justamente la zona que
 * este helper existe para esquivar. El caso de diciembre se resuelve a mano.
 */
export function currentBoliviaMonth(): BoliviaMonth {
  const today = boliviaToday()
  const month = today.slice(0, 7)
  const year = Number(month.slice(0, 4))
  const monthNumber = Number(month.slice(5, 7))

  const nextYear = monthNumber === 12 ? year + 1 : year
  const nextMonth = monthNumber === 12 ? 1 : monthNumber + 1

  return {
    month,
    monthStart: `${month}-01`,
    nextMonthStart: `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`,
  }
}

/**
 * `'2026-08'` → `'agosto 2026'`. Recibe el `month` de `currentBoliviaMonth()`,
 * que ya viene resuelto en hora Bolivia — acá solo se le da formato, así que no
 * hace falta volver a pasar por la zona.
 */
export function monthLabel(month: string): string {
  const year = Number(month.slice(0, 4))
  const monthNumber = Number(month.slice(5, 7))
  return format(new Date(year, monthNumber - 1, 1), 'LLLL yyyy', { locale: es })
}
