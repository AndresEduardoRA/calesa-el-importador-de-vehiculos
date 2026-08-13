import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'

export interface OwnerCommittedMoney {
  /** Suma de `amount_usd` de gastos vivos de vehículos SIN venta registrada. */
  totalUsd: number
  /** Desglose por `vehicle_expenses.kind`, mismo criterio que el RPC de margen. */
  externalUsd: number
  internalUsd: number
  /** Cuántos vehículos aportan al total. */
  vehicleCount: number
  /** false: sin `logistics.read.all` → el bloque no se renderiza. */
  hasAccess: boolean
  /** true: había más gastos vivos que `EXPENSE_SCAN_LIMIT`. */
  truncated: boolean
}

// PostgREST no hace GROUP BY, así que la suma se arma en JS sobre tres columnas
// por fila. Tope alto porque las filas son mínimas, pero explícito.
const EXPENSE_SCAN_LIMIT = 5000

/**
 * "Plata comprometida": gastos ya registrados en vehículos que todavía no
 * tienen venta.
 *
 * ⚠ **Es un proxy, no un dato contable.** Tres razones concretas, todas
 * visibles también en la UI para que nadie lo lea como exacto:
 *
 * 1. **"Sin fila en `sales`" ≠ "no vendido".** No existe UI que registre ventas
 *    (cero `.from('sales')` en el resto de `src/`), así que hoy *todos* los
 *    vehículos se ven como no vendidos y este número equivale a la totalidad de
 *    los gastos vivos. Se vuelve significativo recién cuando haya ventas
 *    cargadas.
 * 2. **Gastos ≠ compromisos.** Son costos ya incurridos, no obligaciones
 *    futuras: no hay en el schema nada que represente un compromiso pendiente.
 * 3. **No descuenta `vehicle_payments`.** Es desembolso bruto, no exposición
 *    neta. Y no se pueden sumar sin decidir algo antes: `amount_usd` en esa
 *    tabla es **cruda y nullable**, con `amount_bob` como alternativa y **sin
 *    columna de TC en la fila** (a diferencia de `vehicle_expenses.amount_usd`,
 *    que es generada con el TC del momento), así que cualquier total en USD de
 *    pagos es incompleto por diseño del schema.
 *
 * El gate es `logistics.read.all` y no es cosmético: la RLS de
 * `vehicle_expenses` es **por vehículo** (`can_access_vehicle_logistics`), así
 * que sin ese permiso la suma volvería **parcial y silenciosamente baja** en vez
 * de vacía. Es peor un total creíble y equivocado que ningún total.
 */
export async function getOwnerCommittedMoney(): Promise<OwnerCommittedMoney> {
  const empty: OwnerCommittedMoney = {
    totalUsd: 0,
    externalUsd: 0,
    internalUsd: 0,
    vehicleCount: 0,
    hasAccess: true,
    truncated: false,
  }

  const can = await getEffectivePermissions()
  if (!can.has('logistics.read.all')) {
    return { ...empty, hasAccess: false }
  }

  const supabase = await createClient()

  const [{ data: soldRows }, { data: expenseRows }] = await Promise.all([
    supabase
      .from('sales')
      .select('vehicle_id')
      .is('deleted_at', null)
      .not('vehicle_id', 'is', null),
    supabase
      .from('vehicle_expenses')
      .select('vehicle_id, amount_usd, kind')
      .is('deleted_at', null)
      .limit(EXPENSE_SCAN_LIMIT + 1),
  ])

  const sold = new Set(
    (soldRows ?? []).flatMap((r) =>
      r.vehicle_id != null ? [r.vehicle_id] : [],
    ),
  )

  const expenses = expenseRows ?? []
  const truncated = expenses.length > EXPENSE_SCAN_LIMIT

  let externalUsd = 0
  let internalUsd = 0
  const vehicles = new Set<string>()

  for (const row of expenses.slice(0, EXPENSE_SCAN_LIMIT)) {
    if (sold.has(row.vehicle_id)) {
      continue
    }
    // `amount_usd` es una columna generada STORED (ya redondeada a 2 decimales
    // con el TC de la fila). Es nullable solo si `exchange_rate_applied` fuera
    // 0/NULL en una fila en bob, que los CHECK de la tabla impiden.
    const amount = row.amount_usd ?? 0
    if (row.kind === 'internal') {
      internalUsd += amount
    } else {
      externalUsd += amount
    }
    vehicles.add(row.vehicle_id)
  }

  return {
    totalUsd: externalUsd + internalUsd,
    externalUsd,
    internalUsd,
    vehicleCount: vehicles.size,
    hasAccess: true,
    truncated,
  }
}
