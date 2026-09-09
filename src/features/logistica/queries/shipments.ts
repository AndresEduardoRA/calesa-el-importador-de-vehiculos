import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { normalizeSearch } from '@/lib/utils'
import { escapeLikePattern } from '@/lib/search-pattern'
import type {
  EntityVehicleRow,
  ShipmentDetail,
  ShipmentFormCatalogs,
  ShipmentsPage,
  ShipmentStatus,
} from '../types'

export interface ShipmentsListFilters {
  q?: string | undefined
  status?: string | undefined
  /** Cuántas filas mostrar. El «Ver 20 más» del pie sube este número. */
  limit?: number | undefined
}

/** Tamaño de página del listado. Mismo número que Declaraciones: las dos
 *  pantallas son grillas de tarjetas de la misma densidad. */
export const SHIPMENTS_PAGE_SIZE = 20

/**
 * Embarques visibles para el caller. La RLS de `shipments`
 * (20260731090004_logistics_shipments.sql) ya resuelve el alcance por
 * asesor — admin/owner ven todos, un asesor solo los que consolidan algún
 * vehículo al que tiene acceso — así que acá no hay que replicar ningún
 * filtro de alcance.
 *
 * **Paginada desde G11** (§E.5, la deuda que quedó de G7). Antes traía TODO lo
 * que PostgREST devolviera —sin `.range()`, sin `count`— y después hacía
 * `.in('shipment_id', <todos los ids>)` para contar vehículos: con siete
 * embarques no dolía, con cientos son las dos mitades del incidente del `414`,
 * la URL larga y el truncado silencioso de `db-max-rows` por debajo. Paginar
 * primero arregla las dos de una: el `.in()` de seguimiento queda acotado a la
 * página por construcción.
 *
 * El desempate por `id` no es cosmético: sin un `ORDER BY` total, dos embarques
 * con la misma `eta` alternan de página y el «Ver 20 más» duplica o saltea
 * filas. Misma lección que La cadena y que Declaraciones.
 */
export async function getShipmentsListData(
  filters: ShipmentsListFilters,
): Promise<ShipmentsPage> {
  const supabase = await createClient()
  const limit = filters.limit ?? SHIPMENTS_PAGE_SIZE

  let query = supabase
    .from('shipments')
    .select(
      'id, reference, status, eta, carrier:contact_companies(name), origin_port:ports!shipments_origin_port_id_fkey(name), destination_port:ports!shipments_destination_port_id_fkey(name)',
      { count: 'exact' },
    )
    .order('eta', { ascending: true, nullsFirst: false })
    .order('id', { ascending: true })
    .range(0, limit - 1)

  if (filters.q) {
    const nq = escapeLikePattern(normalizeSearch(filters.q))
    query = query.ilike('reference', `%${nq}%`)
  }
  if (filters.status) {
    query = query.eq('status', filters.status)
  }

  const { data: shipments, count } = await query
  const rows = shipments ?? []
  if (rows.length === 0) {
    return { items: [], total: count ?? 0 }
  }

  // Acotado a los ids de ESTA página, como manda la regla del proyecto para
  // toda query de seguimiento.
  const shipmentIds = rows.map((s) => s.id)
  const { data: counts } = await supabase
    .from('shipment_vehicles')
    .select('shipment_id')
    .in('shipment_id', shipmentIds)
    .is('removed_at', null)

  const countByShipment = new Map<string, number>()
  for (const row of counts ?? []) {
    countByShipment.set(
      row.shipment_id,
      (countByShipment.get(row.shipment_id) ?? 0) + 1,
    )
  }

  const items = rows.map((s) => {
    const carrier = Array.isArray(s.carrier) ? s.carrier[0] : s.carrier
    const origin = Array.isArray(s.origin_port)
      ? s.origin_port[0]
      : s.origin_port
    const destination = Array.isArray(s.destination_port)
      ? s.destination_port[0]
      : s.destination_port
    return {
      id: s.id,
      reference: s.reference,
      status: s.status as ShipmentStatus,
      carrierName: carrier?.name ?? null,
      originPortName: origin?.name ?? null,
      destinationPortName: destination?.name ?? null,
      eta: s.eta,
      vehicleCount: countByShipment.get(s.id) ?? 0,
    }
  })

  return { items, total: count ?? items.length }
}

/** Los cuatro conteos por estado — las tiles de `/logistica/embarques`
 *  (`docs/rediseno/logistica.dc.html`). Sobre TODO el alcance (no la página):
 *  son filtros, y un filtro que se calcula sobre lo ya paginado mentiría
 *  apenas hubiera un «Ver 20 más» pendiente. Barato porque `shipments` no es
 *  una tabla de escala de vehículos — se trae la columna entera, sin `.in()`
 *  de por medio, mismo criterio que un `count: 'exact', head: true` suelto. */
export interface ShipmentStatusCounts {
  planned: number
  in_transit: number
  arrived: number
  closed: number
}

export async function getShipmentStatusCounts(): Promise<ShipmentStatusCounts> {
  const supabase = await createClient()
  const { data } = await supabase.from('shipments').select('status')
  const counts: ShipmentStatusCounts = {
    planned: 0,
    in_transit: 0,
    arrived: 0,
    closed: 0,
  }
  for (const row of data ?? []) {
    const status = row.status as ShipmentStatus
    counts[status] += 1
  }
  return counts
}

export async function getShipmentDetail(
  shipmentId: string,
): Promise<ShipmentDetail | null> {
  const supabase = await createClient()

  const { data: shipment } = await supabase
    .from('shipments')
    .select(
      'id, reference, carrier_company_id, origin_port_id, destination_port_id, status, created_at, departure_at, eta, arrived_at, notes, carrier:contact_companies(name), origin_port:ports!shipments_origin_port_id_fkey(name), destination_port:ports!shipments_destination_port_id_fkey(name)',
    )
    .eq('id', shipmentId)
    .maybeSingle()
  if (!shipment) {
    return null
  }

  const { data: vehiclesRaw } = await supabase
    .from('shipment_vehicles')
    .select(
      'id, vehicle:vehicles(id, lot, name, current_state_id, current_state:vehicle_states!vehicles_current_state_fk(name, color))',
    )
    .eq('shipment_id', shipmentId)
    .is('removed_at', null)
    .order('added_at', { ascending: true })

  const vehicles: EntityVehicleRow[] = (vehiclesRaw ?? []).flatMap((row) => {
    const vehicle = Array.isArray(row.vehicle) ? row.vehicle[0] : row.vehicle
    if (!vehicle) {
      return []
    }
    const state = Array.isArray(vehicle.current_state)
      ? vehicle.current_state[0]
      : vehicle.current_state
    return [
      {
        entityVehicleId: row.id,
        vehicleId: vehicle.id,
        lot: vehicle.lot,
        name: vehicle.name,
        currentStateId: vehicle.current_state_id,
        currentStateName: state?.name ?? null,
        currentStateColor: state?.color ?? null,
      },
    ]
  })

  const carrier = Array.isArray(shipment.carrier)
    ? shipment.carrier[0]
    : shipment.carrier
  const originPort = Array.isArray(shipment.origin_port)
    ? shipment.origin_port[0]
    : shipment.origin_port
  const destinationPort = Array.isArray(shipment.destination_port)
    ? shipment.destination_port[0]
    : shipment.destination_port

  return {
    id: shipment.id,
    reference: shipment.reference,
    carrierCompanyId: shipment.carrier_company_id,
    originPortId: shipment.origin_port_id,
    destinationPortId: shipment.destination_port_id,
    carrierName: carrier?.name ?? null,
    originPortName: originPort?.name ?? null,
    destinationPortName: destinationPort?.name ?? null,
    status: shipment.status as ShipmentStatus,
    createdAt: shipment.created_at,
    departureAt: shipment.departure_at,
    eta: shipment.eta,
    arrivedAt: shipment.arrived_at,
    notes: shipment.notes,
    vehicles,
  }
}

/**
 * Puertos para el form de alta/edición. Se llama solo cuando
 * `canWriteShipments`. La naviera sale de `getLogisticsCatalogs()`
 * (`contact_companies`, compartida con el prorrateo de flete) — no se
 * repite acá.
 */
export async function getShipmentFormCatalogs(): Promise<ShipmentFormCatalogs> {
  const supabase = await createClient()
  const { data: ports } = await supabase
    .from('ports')
    .select('id, name')
    .eq('is_available', true)
    .order('name')
  return { ports: ports ?? [] }
}

/**
 * El embarque activo (si hay) al que consolida un vehículo — para mostrarlo
 * con link en la ficha del vehículo (`vehiculos`). RLS de `shipment_vehicles`
 * (`can_access_vehicle_logistics(vehicle_id)`) ya resuelve el alcance: si el
 * caller no puede ver la logística de este vehículo, esto devuelve `null`
 * igual que el resto de `getVehicleLogisticsData`.
 */
export async function getVehicleActiveShipment(
  vehicleId: string,
): Promise<{ id: string; reference: string | null } | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('shipment_vehicles')
    .select('shipment:shipments(id, reference)')
    .eq('vehicle_id', vehicleId)
    .is('removed_at', null)
    .maybeSingle()
  if (!data) {
    return null
  }
  const shipment = Array.isArray(data.shipment)
    ? data.shipment[0]
    : data.shipment
  return shipment ?? null
}
