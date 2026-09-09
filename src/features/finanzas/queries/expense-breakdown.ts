import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { boliviaMonthRange } from '@/features/dashboard/lib/bolivia-month'

export interface ExpenseCategoryRow {
  categoryId: string
  label: string
  totalUsd: number
  count: number
  /** Cómo se repartió el total de esa categoría entre los dos `kind`. */
  externalUsd: number
  internalUsd: number
  /** `kind` dominante: decide el color de la barra. */
  kind: 'external' | 'internal'
}

export interface ExpenseBreakdownData {
  /** De mayor a menor gasto. */
  rows: ExpenseCategoryRow[]
  totalUsd: number
  externalUsd: number
  internalUsd: number
  /** Gastos vivos con fecha en el mes. */
  count: number
  /** false: sin `logistics.read.all` → el bloque no se renderiza. */
  hasAccess: boolean
  /** true: había más gastos en el mes que `EXPENSE_SCAN_LIMIT`. */
  truncated: boolean
}

// Un mes de gastos son cientos de filas, no miles; el tope es red de seguridad.
// Mismo criterio (y mismo orden de magnitud) que `getOwnerCommittedMoney`.
const EXPENSE_SCAN_LIMIT = 5000

/**
 * Gasto real del mes repartido por categoría del catálogo.
 *
 * **La lectura ya viene acotada al mes en SQL** (`expense_date` entre el 1 y el
 * 1 del siguiente, calendario Bolivia) y pide **tres columnas**, no la fila
 * entera: lo que cruza el cable es un mes de gastos, nunca la tabla. El
 * `GROUP BY` final va en JS porque PostgREST lo rechaza —las funciones de
 * agregado están deshabilitadas en esta instancia (`PGRST123`, "Use of
 * aggregate functions is not allowed")— y empujarlo a SQL de verdad exigiría
 * una vista o un RPC nuevos, o sea una migración, que está fuera de alcance.
 * Es la misma solución que ya toma `getOwnerCommittedMoney`.
 *
 * `amount_usd` es una columna **generada STORED**: ya viene convertida con el
 * `exchange_rate_applied` que la fila guardó el día del gasto. Por eso el
 * histórico no se mueve si el TC de referencia se corrige después — y por eso
 * acá no hay ninguna conversión de moneda.
 *
 * El gate `logistics.read.all` no es cosmético, por la misma razón que en
 * `getOwnerCommittedMoney`: la RLS de `vehicle_expenses` es **por vehículo**
 * (`can_access_vehicle_logistics`), así que sin ese permiso el total volvería
 * parcial y silenciosamente bajo en vez de vacío.
 */
export async function getExpenseBreakdown(
  month: string,
): Promise<ExpenseBreakdownData> {
  const empty: ExpenseBreakdownData = {
    rows: [],
    totalUsd: 0,
    externalUsd: 0,
    internalUsd: 0,
    count: 0,
    hasAccess: true,
    truncated: false,
  }

  const can = await getEffectivePermissions()
  if (!can.has('logistics.read.all')) {
    return { ...empty, hasAccess: false }
  }

  const { monthStart, nextMonthStart } = boliviaMonthRange(month)
  const supabase = await createClient()

  // El catálogo son 14 filas y no depende del mes: se lee entero, es el caso
  // "dato agregado" de CLAUDE.md — acotarlo por ids no ahorraría nada.
  const [{ data: expenseRows }, { data: categoryRows }] = await Promise.all([
    supabase
      .from('vehicle_expenses')
      .select('expense_category_id, amount_usd, kind')
      .is('deleted_at', null)
      .gte('expense_date', monthStart)
      .lt('expense_date', nextMonthStart)
      .limit(EXPENSE_SCAN_LIMIT + 1),
    supabase.from('expense_categories').select('id, name'),
  ])

  const expenses = expenseRows ?? []
  const truncated = expenses.length > EXPENSE_SCAN_LIMIT
  const nameById = new Map((categoryRows ?? []).map((c) => [c.id, c.name]))

  const acc = new Map<string, { ext: number; int: number; count: number }>()
  let externalUsd = 0
  let internalUsd = 0

  for (const row of expenses.slice(0, EXPENSE_SCAN_LIMIT)) {
    // Nullable solo si `exchange_rate_applied` fuera 0/NULL en una fila en bob,
    // que los CHECK de la tabla impiden. Ver `getOwnerCommittedMoney`.
    const amount = row.amount_usd ?? 0
    const internal = row.kind === 'internal'
    if (internal) {
      internalUsd += amount
    } else {
      externalUsd += amount
    }

    const bucket = acc.get(row.expense_category_id) ?? {
      ext: 0,
      int: 0,
      count: 0,
    }
    bucket.count += 1
    if (internal) {
      bucket.int += amount
    } else {
      bucket.ext += amount
    }
    acc.set(row.expense_category_id, bucket)
  }

  const rows = [...acc.entries()]
    .map<ExpenseCategoryRow>(([categoryId, sums]) => ({
      categoryId,
      // Una categoría borrada del catálogo deja gastos huérfanos de etiqueta;
      // el FK no es ON DELETE CASCADE, así que puede pasar.
      label: nameById.get(categoryId) ?? 'Categoría sin nombre',
      totalUsd: sums.ext + sums.int,
      count: sums.count,
      externalUsd: sums.ext,
      internalUsd: sums.int,
      kind: sums.int > sums.ext ? 'internal' : 'external',
    }))
    .sort((a, b) => b.totalUsd - a.totalUsd)

  return {
    rows,
    totalUsd: externalUsd + internalUsd,
    externalUsd,
    internalUsd,
    count: Math.min(expenses.length, EXPENSE_SCAN_LIMIT),
    hasAccess: true,
    truncated,
  }
}
