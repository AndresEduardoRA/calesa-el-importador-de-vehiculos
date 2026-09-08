import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { boliviaToday } from '@/lib/dates'
import type { DeclarationTaxStatus, TaxPaymentStatus } from '../lib/tax-payment'

/**
 * El estado de pago de tributos de un conjunto de declaraciones.
 *
 * **No deriva nada acá.** La condición de «pagada» vive entera en el `case` de
 * `logistics_customs_tax_status()` (ver su `COMMENT`), y esta función solo
 * transporta el resultado. Si algún día la tabla y el detalle discrepan, hay
 * un solo lugar donde mirar.
 *
 * **Escala.** Un `.rpc()` viaja por POST con los argumentos en el body, así
 * que pasarle 20 o 2.000 ids cuesta lo mismo en la línea de request: el techo
 * de ~8 KiB de §E.5 no está en el camino. Aun así el llamante pasa **los ids
 * de la página ya acotada**, porque el resultado vuelve como una fila por
 * declaración y `db-max-rows` sí acota eso.
 */
export async function getDeclarationsTaxStatus(
  declarationIds: string[],
  client?: SupabaseClient<Database>,
): Promise<Map<string, DeclarationTaxStatus>> {
  const out = new Map<string, DeclarationTaxStatus>()
  if (declarationIds.length === 0) {
    return out
  }
  const supabase = client ?? (await createClient())
  const { data, error } = await supabase.rpc('logistics_customs_tax_status', {
    p_declaration_ids: declarationIds,
  })
  if (error || !data) {
    return out
  }
  for (const row of data) {
    out.set(row.declaration_id, {
      declarationId: row.declaration_id,
      taxDueDate: row.tax_due_date,
      activeVehicles: Number(row.active_vehicles ?? 0),
      paidVehicles: Number(row.paid_vehicles ?? 0),
      lastPaymentDate: row.last_payment_date,
      amountUsd: row.amount_usd == null ? null : Number(row.amount_usd),
      vehiclesWithReceipt: Number(row.vehicles_with_receipt ?? 0),
      status: row.status as TaxPaymentStatus,
    })
  }
  return out
}

/**
 * El estado de UNA declaración. Devuelve un neutro (`sin-vehiculos`) cuando el
 * RPC no trajo fila, que es lo que pasa si la declaración no existe o la RLS
 * la esconde: **nunca** `pagado`, para que un vacío no se lea como un pago.
 */
export async function getDeclarationTaxStatus(
  declarationId: string,
  taxDueDate: string | null,
): Promise<DeclarationTaxStatus> {
  const byId = await getDeclarationsTaxStatus([declarationId])
  return (
    byId.get(declarationId) ?? {
      declarationId,
      taxDueDate,
      activeVehicles: 0,
      paidVehicles: 0,
      lastPaymentDate: null,
      amountUsd: null,
      vehiclesWithReceipt: 0,
      status: 'sin-vehiculos',
    }
  )
}

/**
 * Cuántas declaraciones están vencidas Y sin pagar. Escalar, así que no lo
 * alcanza `db-max-rows`: es exacto a cualquier N. Lo consumen el badge de la
 * sidebar y el subtítulo de la pantalla, que por eso no pueden contradecir a
 * la columna de la tabla — los tres salen del mismo `case`.
 */
export async function getOverdueDeclarationsCount(
  client?: SupabaseClient<Database>,
): Promise<number | null> {
  const supabase = client ?? (await createClient())
  const { data, error } = await supabase.rpc(
    'logistics_customs_overdue_count',
    { p_today: boliviaToday() },
  )
  if (error) {
    return null
  }
  return Number(data ?? 0)
}
