import 'server-only'

import { createClient } from '@/lib/supabase/server'
import {
  getEntityVehiclesReadiness,
  type EntityVehicleReadiness,
} from './entity-vehicle-readiness'
import type { VehicleState } from '@/types/database'

/** El prefijo con el que `prorateShipmentFreight` firma la nota del gasto. */
const FREIGHT_NOTE_PREFIX = 'Prorrateo de flete del embarque '

export interface ShipmentVehicleReadiness extends EntityVehicleReadiness {
  /** Flete prorrateado de ESTE embarque, en la moneda del gasto. `null` si
   *  todavía no se prorrateó. */
  freight: { amount: number; currency: string } | null
}

/**
 * La readiness de los vehículos de un embarque: lo compartido con
 * declaraciones sale de `getEntityVehiclesReadiness()`; acá se le suma el
 * flete, que es lo único propio de esta entidad.
 */
export async function getShipmentVehiclesReadiness(
  shipmentId: string,
  shipmentReference: string | null,
  vehicles: { vehicleId: string; currentStateId: string | null }[],
  boardStates: VehicleState[],
): Promise<Map<string, ShipmentVehicleReadiness>> {
  const out = new Map<string, ShipmentVehicleReadiness>()
  if (vehicles.length === 0) {
    return out
  }

  const supabase = await createClient()
  const vehicleIds = vehicles.map((v) => v.vehicleId)

  const [readiness, { data: expenses }] = await Promise.all([
    getEntityVehiclesReadiness(vehicles, boardStates),
    // `vehicle_expenses` NO tiene `shipment_id`: el único rastro del embarque
    // es el texto de la nota que escribe `prorateShipmentFreight`. Se filtra
    // por ese prefijo y se desempata en TS contra `reference ?? id`, que es
    // lo que esa action interpola. Es una heurística, no una FK — si el
    // embarque se renombró después de prorratear, la columna cae a «—», que
    // es preferible a atribuirle el flete de otro.
    //
    // ⚠ No copiar este patrón: los tributos de una declaración SÍ tienen una
    // FK real (`expense_category_id`), así que su lectura no adivina nada.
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
  const mine = `${FREIGHT_NOTE_PREFIX}${shipmentReference ?? shipmentId}`
  for (const e of expenses ?? []) {
    if (e.notes == null || !e.notes.startsWith(mine)) {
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

export type { EntityVehicleReadiness }
