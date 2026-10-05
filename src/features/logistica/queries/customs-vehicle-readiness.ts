import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { CUSTOMS_TAXES_PURPOSE } from '@/features/configuracion/lib/catalog-purpose'
import {
  getEntityVehiclesReadiness,
  type EntityVehicleReadiness,
} from './entity-vehicle-readiness'
import type { VehicleState } from '@/types/database'

export interface CustomsVehicleReadiness extends EntityVehicleReadiness {
  /** Tributos ya imputados a ESTE vehículo, en USD. `null` si no se registró
   *  ninguno todavía — que es lo que hace que la DUI no cuente como pagada. */
  taxAmountUsd: number | null
  /** ¿Alguno de esos gastos tiene el comprobante adjunto? */
  hasReceipt: boolean
}

/**
 * La readiness de los vehículos de una declaración: lo compartido con
 * embarques sale de `getEntityVehiclesReadiness()`; acá se le suma lo que se
 * pagó de tributos por vehículo.
 *
 * **Esto no adivina nada, a diferencia del flete.** El flete de un embarque no
 * tiene FK y `getShipmentGroupReadiness` lo tiene que reconocer por el
 * prefijo de la nota; los tributos tienen `expense_category_id`, así que el
 * filtro es la categoría marcada «Se usa como» tributos (H13), por la FK y
 * no por una heurística de texto. `deleted_at is null` va
 * explícito: un gasto borrado suave no pagó nada.
 *
 * **Ojo con lo que este número NO es**: es el detalle por vehículo, para la
 * columna de la tabla del panel. Si la DUI está pagada o no lo decide
 * `logistics_customs_tax_status()`, y ese es el único lugar donde vive esa
 * condición — acá no se la vuelve a derivar.
 */
export async function getCustomsVehiclesReadiness(
  vehicles: { vehicleId: string; currentStateId: string | null }[],
  boardStates: VehicleState[],
): Promise<Map<string, CustomsVehicleReadiness>> {
  const out = new Map<string, CustomsVehicleReadiness>()
  if (vehicles.length === 0) {
    return out
  }

  const supabase = await createClient()
  const vehicleIds = vehicles.map((v) => v.vehicleId)

  const [readiness, { data: expenses }] = await Promise.all([
    getEntityVehiclesReadiness(vehicles, boardStates),
    supabase
      .from('vehicle_expenses')
      .select(
        'vehicle_id, amount_usd, receipt_storage_path, category:expense_categories!inner(purpose_key)',
      )
      .in('vehicle_id', vehicleIds)
      .eq('category.purpose_key', CUSTOMS_TAXES_PURPOSE)
      .is('deleted_at', null),
  ])

  const taxByVehicle = new Map<
    string,
    { amountUsd: number; hasReceipt: boolean }
  >()
  for (const e of expenses ?? []) {
    const prev = taxByVehicle.get(e.vehicle_id)
    taxByVehicle.set(e.vehicle_id, {
      amountUsd: (prev?.amountUsd ?? 0) + Number(e.amount_usd ?? 0),
      hasReceipt: (prev?.hasReceipt ?? false) || e.receipt_storage_path != null,
    })
  }

  for (const v of vehicles) {
    const base = readiness.get(v.vehicleId)
    if (!base) {
      continue
    }
    const tax = taxByVehicle.get(v.vehicleId)
    out.set(v.vehicleId, {
      ...base,
      taxAmountUsd: tax?.amountUsd ?? null,
      hasReceipt: tax?.hasReceipt ?? false,
    })
  }

  return out
}
