import { fmtUsd } from '@/lib/utils'
import { monthLabel } from '@/features/dashboard/lib/bolivia-month'

export interface FinanceHeadlineInput {
  month: string
  /** true: el mes elegido es el que está corriendo (todavía no cerró). */
  isCurrentMonth: boolean
  /** Vehículos con venta registrada en el mes. */
  closedSales: number
  /** Cuántos de esos cerrados tienen cotización activa. */
  quotedRows: number
  /** Suma de cotizados. Cubre solo `quotedRows` filas. */
  quotedUsd: number
  /** Costo real **de esas mismas** `quotedRows` filas — el par comparable. */
  quotedRealCostUsd: number
  /** Ganancia del mes: venta − costo real. */
  profitUsd: number
  /** Gasto del mes entero, de cualquier vehículo. */
  monthExpenseUsd: number
  /** Saldo abierto total, hoy. No depende del mes elegido. */
  receivableUsd: number
  /** Plata comprometida, hoy. No depende del mes elegido. */
  committedUsd: number
  committedVehicles: number
  /** Vehículos en curso que se pasaron de lo cotizado. */
  overBudget: number
  /** Vehículos en curso que se pudieron medir. */
  measuredInProgress: number
}

export interface FinanceHeadline {
  periodLabel: string
  titular: string
  bajada: string
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

/**
 * Titular + bajada de `/finanzas`, en la línea del `buildOwnerHeadline` del
 * panel: una lectura de una frase del período elegido, no una etiqueta.
 *
 * Tres formas, y la que manda es **si hubo cierres**, no si el mes terminó:
 *
 * 1. **Con cerrados** → la promesa contra el resultado: cuánto se cotizó,
 *    cuánto costó y de qué lado quedó la diferencia.
 * 2. **Sin cerrados pero con gasto** → el mes está gastando sin cerrar nada.
 * 3. **Sin cerrados y sin gasto** → el mes está vacío, y se dice así en vez de
 *    mostrar una frase con ceros que se leería como un resultado.
 *
 * La bajada siempre lleva lo que **no** depende del mes (comprometido, por
 * cobrar, desviaciones en curso): son el estado de hoy y no cambian al mirar
 * un mes cerrado, así que se etiquetan como "hoy" y no como parte del período.
 */
export function buildFinanceHeadline(
  input: FinanceHeadlineInput,
): FinanceHeadline {
  const label = monthLabel(input.month)
  const periodLabel = `${label} · ${input.isCurrentMonth ? 'en curso' : 'mes cerrado'}`

  const variance = input.quotedUsd - input.quotedRealCostUsd
  const parked =
    input.committedVehicles > 0
      ? `${fmtUsd(input.committedUsd)} ${plural(input.committedVehicles, 'está parado en 1 vehículo', `están parados en ${input.committedVehicles} vehículos`)} sin venta registrada`
      : 'No hay plata parada en vehículos sin venta'

  const overBudgetClause =
    input.measuredInProgress === 0
      ? ''
      : ` De los ${input.measuredInProgress} en curso con cotización y gasto, ${input.overBudget} ${plural(input.overBudget, 'ya se pasó', 'ya se pasaron')} de lo cotizado.`

  const pendingClause =
    input.receivableUsd > 0
      ? ` Quedan ${fmtUsd(input.receivableUsd)} sin cobrar.`
      : ''

  // Lo que no depende del mes elegido va siempre, y siempre con "Hoy" delante:
  // mirando agosto, el comprometido y la cobranza siguen siendo los de hoy.
  const today = `Hoy, ${parked}.${overBudgetClause}${pendingClause}`

  if (input.closedSales === 0) {
    return {
      periodLabel,
      titular:
        input.monthExpenseUsd > 0
          ? `Van ${fmtUsd(input.monthExpenseUsd)} de gasto en ${label} y todavía ninguna venta cerrada.`
          : `${label} todavía no registra ventas cerradas ni gasto cargado.`,
      bajada: today,
    }
  }

  const ventas = `${input.closedSales} ${plural(input.closedSales, 'venta', 'ventas')}`

  // Sin ninguna cotización activa no hay promesa contra la que medir el
  // resultado: el titular lidera con la ganancia en vez de inventar una
  // comparación. Es el caso normal, no el raro: en la base local 16 de las 20
  // ventas de agosto no tienen cotización activa.
  if (input.quotedRows === 0) {
    return {
      periodLabel,
      titular: `${label} cerró ${ventas} y ${fmtUsd(input.profitUsd)} de ganancia.`,
      bajada: `Ninguna tiene cotización activa, así que no hay contra qué medir la desviación. ${today}`,
    }
  }

  // ⚠ El par cotizado/gastado es el de las `quotedRows` filas CON cotización,
  // no el del mes entero: un cerrado sin cotización aporta costo real y no
  // aporta cotizado, y compararlos diría "nos pasamos" cuando lo único que
  // pasa es que falta la cotización. Ver `sumClosed` en `closed-sales-table`.
  const side = variance >= 0 ? 'por debajo' : 'por encima'
  const scope =
    input.quotedRows === input.closedSales
      ? ''
      : ` (${input.quotedRows} de ${input.closedSales} con cotización activa)`
  return {
    periodLabel,
    titular: `Cotizamos ${fmtUsd(input.quotedUsd)} y gastamos ${fmtUsd(input.quotedRealCostUsd)}${scope}: ${label} cerró ${fmtUsd(Math.abs(variance))} ${side} de lo cotizado.`,
    bajada: `${ventas} y ${fmtUsd(input.profitUsd)} de ganancia en total. ${today}`,
  }
}
