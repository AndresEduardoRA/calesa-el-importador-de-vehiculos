import 'server-only'

import { createClient } from '@/lib/supabase/server'

/** La cotización final que cerró la venta de un vehículo. */
export interface SoldVehicleInfo {
  quoteId: string
  soldAt: string
}

/**
 * Para un conjunto de vehículos, cuál de sus cotizaciones cerró la venta.
 *
 * «Vendido» = existe una cotización `kind='final'` y `status='active'` que
 * apunta a ese vehículo — la misma definición que usa
 * `getDeliveredQuoteForVehicle` para el aviso del cotizador.
 *
 * POR QUÉ `vehicles` Y `office_vehicles`, PERO NO `catalog_vehicles`
 *
 * El aviso sólo tiene sentido sobre una UNIDAD FÍSICA: un lote de Copart o un
 * auto que está en la oficina se venden una vez, así que las demás preventas
 * sobre él quedaron sin objeto. Una fila de `catalog_vehicles` es un MODELO del
 * catálogo China, del que se pueden vender muchos: avisar «ya se vendió» ahí
 * sería sencillamente falso.
 *
 * Una sola consulta con `.in()` para toda la página, no una por card.
 */
export async function getSoldVehicleInfo({
  vehicleIds,
  officeVehicleIds,
}: {
  vehicleIds: string[]
  officeVehicleIds: string[]
}): Promise<{
  byVehicle: Map<string, SoldVehicleInfo>
  byOfficeVehicle: Map<string, SoldVehicleInfo>
}> {
  const byVehicle = new Map<string, SoldVehicleInfo>()
  const byOfficeVehicle = new Map<string, SoldVehicleInfo>()

  if (vehicleIds.length === 0 && officeVehicleIds.length === 0) {
    return { byVehicle, byOfficeVehicle }
  }

  const supabase = await createClient()

  // `or()` con dos `in()` para resolverlo en un solo viaje. El filtro se arma
  // con ids que ya vienen de la BD, así que no hay término libre que sanear.
  const clauses: string[] = []
  if (vehicleIds.length > 0) {
    clauses.push(`vehicle_id.in.(${vehicleIds.join(',')})`)
  }
  if (officeVehicleIds.length > 0) {
    clauses.push(`office_vehicle_id.in.(${officeVehicleIds.join(',')})`)
  }

  const { data } = await supabase
    .from('quotes')
    .select('id, vehicle_id, office_vehicle_id, created_at')
    .eq('kind', 'final')
    .eq('status', 'active')
    .or(clauses.join(','))
    .order('created_at', { ascending: false })

  // Orden descendente + primera escritura gana = la venta más reciente.
  for (const row of data ?? []) {
    const info: SoldVehicleInfo = { quoteId: row.id, soldAt: row.created_at }
    if (row.vehicle_id && !byVehicle.has(row.vehicle_id)) {
      byVehicle.set(row.vehicle_id, info)
    }
    if (row.office_vehicle_id && !byOfficeVehicle.has(row.office_vehicle_id)) {
      byOfficeVehicle.set(row.office_vehicle_id, info)
    }
  }

  return { byVehicle, byOfficeVehicle }
}
