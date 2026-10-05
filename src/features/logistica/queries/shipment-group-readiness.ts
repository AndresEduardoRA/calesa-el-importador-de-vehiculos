import 'server-only'

import { createClient } from '@/lib/supabase/server'
import {
  getEntityVehiclesReadiness,
  type EntityVehicleReadiness,
} from './entity-vehicle-readiness'
import { FREIGHT_NOTE_PREFIX, isGroupFreightNote } from '../lib/shipment-groups'
import type { VehicleState } from '@/types/database'

export interface ShipmentGroupVehicleReadiness extends EntityVehicleReadiness {
  /** Flete prorrateado de ESTE embarque, en la moneda del gasto. `null` si
   *  todavía no se prorrateó. */
  freight: { amount: number; currency: string } | null
}

/**
 * La readiness de los vehículos de un embarque: lo compartido con
 * declaraciones sale de `getEntityVehiclesReadiness()`; acá se le suma el
 * flete, que es lo único propio del embarque.
 */
export async function getShipmentGroupReadiness(
  reference: string,
  vehicles: { vehicleId: string; currentStateId: string | null }[],
  boardStates: VehicleState[],
): Promise<Map<string, ShipmentGroupVehicleReadiness>> {
  const out = new Map<string, ShipmentGroupVehicleReadiness>()
  if (vehicles.length === 0) {
    return out
  }

  const supabase = await createClient()
  const vehicleIds = vehicles.map((v) => v.vehicleId)

  const [readiness, { data: expenses }] = await Promise.all([
    getEntityVehiclesReadiness(vehicles, boardStates),
    // `vehicle_expenses` NO tiene una columna que lo ate al embarque: el único
    // rastro es el texto de la nota que escribe el prorrateo
    // (`freightNote`). Se filtra por el prefijo y se desempata en TS contra la
    // referencia exacta (`isGroupFreightNote`). Los prorrateos de antes del
    // paso de Embarques firmaban con la referencia de `shipments`, que A3 copió
    // a `booking_reference`: se reconocen igual. Es una heurística, no una FK.
    supabase
      .from('vehicle_expenses')
      .select('vehicle_id, amount, currency, notes')
      .in('vehicle_id', vehicleIds)
      .is('deleted_at', null)
      .like('notes', `${FREIGHT_NOTE_PREFIX}%`),
  ])

  const freightByVehicle = new Map<
    string,
    { amount: number; currency: string }
  >()
  for (const e of expenses ?? []) {
    if (!isGroupFreightNote(e.notes, reference)) {
      continue
    }
    const prev = freightByVehicle.get(e.vehicle_id)
    freightByVehicle.set(e.vehicle_id, {
      amount: (prev?.amount ?? 0) + Number(e.amount ?? 0),
      currency: e.currency,
    })
  }

  for (const v of vehicles) {
    const base = readiness.get(v.vehicleId)
    if (!base) {
      continue
    }
    out.set(v.vehicleId, {
      ...base,
      freight: freightByVehicle.get(v.vehicleId) ?? null,
    })
  }

  return out
}
