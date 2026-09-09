import 'server-only'

import {
  monthsEndingAt,
  shortMonthLabel,
} from '@/features/dashboard/lib/bolivia-month'
import {
  getOwnerMargins,
  type OwnerMarginsData,
} from '@/features/dashboard/queries/owner-margins'

export interface MonthProfit {
  /** `'YYYY-MM'`. */
  month: string
  /** `'ago'` — etiqueta del eje. */
  shortLabel: string
  /** Suma de `marginUsd` no nulos: venta − costo real. */
  profitUsd: number
  /** Vehículos con venta registrada en el mes (deduplicados por vehículo). */
  salesCount: number
  /** Ventas del mes sin `sale_price_usd`, excluidas de `profitUsd`. */
  rowsWithoutPrice: number
}

export interface MonthlyProfitData {
  /** Del más viejo al más nuevo. Siempre `MONTHS_IN_SERIES` elementos. */
  series: MonthProfit[]
  /** Ventas cerradas sumando toda la serie. */
  totalSales: number
  /** Ganancia sumando toda la serie. */
  totalProfitUsd: number
  /** `getOwnerMargins()` completo de cada mes, por si quien llama lo necesita. */
  byMonth: Map<string, OwnerMarginsData>
  /** false: sin `logistics.margin.read` → el bloque no se renderiza. */
  hasMarginAccess: boolean
  /** true: algún mes de la serie tocó el tope de `getOwnerMargins`. */
  truncated: boolean
}

/** Los seis meses del mockup. La ventana termina siempre en el mes en curso. */
export const MONTHS_IN_SERIES = 6

/**
 * Ganancia mes a mes de los últimos `MONTHS_IN_SERIES` meses.
 *
 * **No recalcula el margen**: llama a `getOwnerMargins(month)` una vez por mes
 * y suma sus `marginUsd`, que salen del RPC `get_vehicle_margin`. Es la única
 * forma de que la barra de un mes y la tabla de cerrados de ese mismo mes no
 * puedan decir cosas distintas — son literalmente el mismo array reducido. Y
 * mantiene vivo el gate: `logistics.margin.read` vive **adentro** del RPC, no
 * en la RLS de `sales`/`quotes`/`vehicle_expenses`, así que derivar la serie
 * con tres lecturas en lote lo habría esquivado.
 *
 * El costo es el que ya documenta `getOwnerMargins`: 1 lectura + N llamadas al
 * RPC por mes, con N acotado por las ventas de un mes. Los seis meses se piden
 * en paralelo, así que las tandas internas de cada uno se solapan en vez de
 * encadenarse.
 *
 * `byMonth` se devuelve entero a propósito: la pantalla necesita las filas del
 * mes elegido para la tabla de cerrados, y sin esto habría que volver a
 * pedirlas — la misma consulta dos veces en el mismo render.
 */
export async function getMonthlyProfit(
  currentMonth: string,
): Promise<MonthlyProfitData> {
  const months = monthsEndingAt(currentMonth, MONTHS_IN_SERIES)
  const results = await Promise.all(months.map((m) => getOwnerMargins(m)))

  const byMonth = new Map(results.map((r) => [r.month, r]))

  if (results.some((r) => !r.hasMarginAccess)) {
    return {
      series: [],
      totalSales: 0,
      totalProfitUsd: 0,
      byMonth,
      hasMarginAccess: false,
      truncated: false,
    }
  }

  const series = results.map<MonthProfit>((r) => ({
    month: r.month,
    shortLabel: shortMonthLabel(r.month),
    profitUsd: r.totalMarginUsd,
    salesCount: r.rows.length,
    rowsWithoutPrice: r.rowsWithoutPrice,
  }))

  return {
    series,
    totalSales: series.reduce((sum, m) => sum + m.salesCount, 0),
    totalProfitUsd: series.reduce((sum, m) => sum + m.profitUsd, 0),
    byMonth,
    hasMarginAccess: true,
    truncated: results.some((r) => r.truncated),
  }
}
