import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { CommittedVehicleRow } from '@/features/dashboard/queries/owner-committed'

export interface BudgetVarianceRow {
  vehicleId: string
  name: string
  lot: string
  /** `quotes.computed_total_usd` de la última cotización activa. */
  quotedUsd: number
  /** Suma de `vehicle_expenses.amount_usd` vivos. */
  realCostUsd: number
  /** Cotizado − costo real. Negativo = se pasó del presupuesto. */
  varianceUsd: number
}

export interface BudgetVarianceData {
  /** Todos los medidos, de la peor desviación a la mejor. */
  rows: BudgetVarianceRow[]
  /** Cuántas filas tienen `varianceUsd < 0`. */
  overBudget: number
  /** Con gasto cargado pero sin cotización activa: no hay contra qué comparar. */
  withoutQuote: number
}

// La tarjeta muestra una barra por vehículo: más de ocho y cada barra queda en
// tres píxeles. El drawer las lista todas. El recorte es de la tarjeta, no de
// la query — los contadores de arriba siguen contando todo.
export const VARIANCE_CARD_ROWS = 8

/**
 * "Desviación presupuestaria" de los vehículos **en curso**: lo cotizado contra
 * lo que se lleva gastado, en los que todavía no tienen venta.
 *
 * ## De dónde sale el "presupuesto"
 *
 * **No existe una columna de presupuesto por vehículo** — se buscó
 * (`information_schema.columns` no tiene ningún `%budget%`/`%presup%`) y no
 * está. Pero la noción sí existe en el schema, con dueño y nombre propios, y
 * es la que se usa acá:
 *
 * - `get_vehicle_margin()` llama `cost_variance_usd` a
 *   `computed_total_usd − Σ gastos vivos` y su `COMMENT` la nombra
 *   literalmente **"desviación presupuestaria"**.
 * - `notify_expense_over_budget()` —el trigger que avisa "Gasto por encima de
 *   lo previsto"— usa **la misma referencia**: el precio de venta si hay venta
 *   registrada y, si no, lo cotizado al cliente.
 *
 * O sea: para un vehículo sin venta, el presupuesto **es** el total de su
 * última cotización activa. Esta tarjeta mira exactamente el caso "sin venta",
 * así que la referencia es el cotizado, igual que el trigger. No se inventó
 * ningún presupuesto.
 *
 * ## Qué entra y qué no
 *
 * Recibe por parámetro el desglose por vehículo de `getOwnerCommittedMoney()`
 * —los vehículos **sin fila en `sales`**, con su gasto vivo ya sumado— y le
 * agrega el cotizado con **una** lectura acotada a esos ids (la regla de
 * .claude/rules/datos.md: la query de seguimiento se acota con los ids de la página, nunca
 * con un filtro sin cota).
 *
 * Dos exclusiones deliberadas, las dos contadas y dichas en la UI:
 *
 * 1. **Sin cotización activa** → no hay contra qué comparar (`withoutQuote`).
 *    Es el mismo `return null` del trigger.
 * 2. **Sin gasto cargado** → no aparece de entrada, porque `byVehicle` solo
 *    lista vehículos con gasto. Es correcto: su desviación sería el
 *    presupuesto entero en verde y se comería la escala de las barras. Un
 *    vehículo que no gastó nada todavía no se desvió de nada.
 */
export async function getBudgetVariance(
  vehicles: CommittedVehicleRow[],
): Promise<BudgetVarianceData> {
  const empty: BudgetVarianceData = {
    rows: [],
    overBudget: 0,
    withoutQuote: 0,
  }
  if (vehicles.length === 0) {
    return empty
  }

  const supabase = await createClient()

  // Acotada a los ids que ya trajo `getOwnerCommittedMoney()`. `quotes` se
  // ordena por `created_at DESC` y se toma la primera aparición de cada
  // vehículo: el MISMO criterio de "última cotización activa" que usan
  // `get_vehicle_margin()` y `get_vehicle_estimate()`.
  const { data } = await supabase
    .from('quotes')
    .select('vehicle_id, computed_total_usd, created_at')
    .eq('status', 'active')
    .not('computed_total_usd', 'is', null)
    .in(
      'vehicle_id',
      vehicles.map((v) => v.vehicleId),
    )
    .order('created_at', { ascending: false })

  const quotedByVehicle = new Map<string, number>()
  for (const quote of data ?? []) {
    if (
      quote.vehicle_id != null &&
      quote.computed_total_usd != null &&
      !quotedByVehicle.has(quote.vehicle_id)
    ) {
      quotedByVehicle.set(quote.vehicle_id, quote.computed_total_usd)
    }
  }

  const measured = vehicles.flatMap<BudgetVarianceRow>((v) => {
    const quotedUsd = quotedByVehicle.get(v.vehicleId)
    if (quotedUsd == null) {
      return []
    }
    return [
      {
        vehicleId: v.vehicleId,
        name: v.name,
        lot: v.lot,
        quotedUsd,
        realCostUsd: v.totalUsd,
        varianceUsd: quotedUsd - v.totalUsd,
      },
    ]
  })

  // Peor primero: los que se pasaron son lo accionable, y son los negativos.
  measured.sort((a, b) => a.varianceUsd - b.varianceUsd)

  return {
    rows: measured,
    overBudget: measured.filter((r) => r.varianceUsd < 0).length,
    withoutQuote: vehicles.length - measured.length,
  }
}
