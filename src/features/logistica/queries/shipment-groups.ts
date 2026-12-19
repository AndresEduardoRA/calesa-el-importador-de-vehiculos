import 'server-only'

import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import type { FilterSearchParams } from '@/lib/filter-params'
import { getLogisticsReadsAll } from '../lib/vehicle-scope'
import { escapeLikePattern, quoteFilterValue } from '@/lib/search-pattern'
import {
  isLegacyShipmentId,
  parseLogisticsFilters,
  resolveShipmentRef,
  type LogisticsFilters,
} from '../lib/logistics-filters'
import {
  SHIPMENT_GROUPS_PAGE_SIZE,
  lockedGroupVehicles,
  parseShipmentGroupFilters,
  shipmentGroupHref,
  shipmentGroupKey,
  shipmentGroupPattern,
  visibleGroupStateIds,
} from '../lib/shipment-groups'
import type {
  ShipmentGroupDetail,
  ShipmentGroupOutOfScopeVehicle,
  ShipmentGroupSummary,
  ShipmentGroupTransport,
  ShipmentGroupVehicle,
  ShipmentGroupsData,
  VehicleStateOption,
} from '../types'
import type { VehicleState } from '@/types/database'

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

/** Techo de filas que devuelve la API en una sola respuesta (`max_rows`). */
const API_MAX_ROWS = 1000

/** Una fase con lo que la hoja y el detalle necesitan (también la marca de H9). */
interface StateRow extends VehicleStateOption {
  allowsContainerAssignment: boolean
}

interface TransportRow {
  vehicle_id: string
  booking_reference: string | null
  container_number: string | null
  carrier_company_id: string | null
  origin_port_id: string | null
  destination_port_id: string | null
  departed_at: string | null
  eta: string | null
  vehicle: {
    id: string
    lot: string
    name: string
    current_state_id: string | null
  } | null
}

const TRANSPORT_SELECT =
  'vehicle_id, booking_reference, container_number, carrier_company_id, origin_port_id, destination_port_id, departed_at, eta, vehicle:vehicles!inner(id, lot, name, current_state_id)'

/**
 * Las fases de USA (24 filas como mucho), con la marca «Se puede asignar contenedor». Cacheada por
 * request: la usan la hoja, el detalle y el filtro.
 */
export const getVehicleStateOptions = cache(async (): Promise<StateRow[]> => {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('vehicle_states')
    .select('id, name, color, is_active, is_final, allows_container_assignment')
    .order('sort_order')
  if (error) {
    throw new Error(`No se pudieron leer las fases: ${error.message}`)
  }
  return (data ?? []).map((s) => ({
    id: s.id,
    name: s.name,
    color: s.color,
    isActive: s.is_active,
    isFinal: s.is_final,
    allowsContainerAssignment: s.allows_container_assignment,
  }))
})

/**
 * Los nombres de las navieras y los puertos que usan estas filas. Los puertos se leen sin vuelta
 * (`ports: leer autenticado`). Las navieras salen de `contact_companies`, y la que la RLS no deja
 * ver (una empresa que pasó a privada) se resuelve con `vehicle_transport_contact_name`, que la
 * sigue nombrando para quien ve la logística del vehículo, como la tarjeta de transporte.
 */
async function readNames(
  supabase: SupabaseServerClient,
  rows: readonly TransportRow[],
): Promise<{ carriers: Map<string, string>; ports: Map<string, string> }> {
  const carrierIds = [
    ...new Set(
      rows.flatMap((r) => (r.carrier_company_id ? [r.carrier_company_id] : [])),
    ),
  ]
  const portIds = [
    ...new Set(
      rows.flatMap((r) =>
        [r.origin_port_id, r.destination_port_id].filter(
          (id): id is string => id != null,
        ),
      ),
    ),
  ]
  const [{ data: companies }, { data: ports }] = await Promise.all([
    carrierIds.length > 0
      ? supabase
          .from('contact_companies')
          .select('id, name')
          .in('id', carrierIds)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    portIds.length > 0
      ? supabase.from('ports').select('id, name').in('id', portIds)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
  ])
  const carriers = new Map((companies ?? []).map((c) => [c.id, c.name]))
  const missing = carrierIds.filter((id) => !carriers.has(id))
  await Promise.all(
    missing.map(async (id) => {
      const vehicleId = rows.find(
        (r) => r.carrier_company_id === id,
      )?.vehicle_id
      if (!vehicleId) {
        return
      }
      const { data } = await supabase.rpc('vehicle_transport_contact_name', {
        p_vehicle_id: vehicleId,
      })
      const name = data?.[0]?.name
      if (name) {
        carriers.set(id, name)
      }
    }),
  )
  return {
    carriers,
    ports: new Map((ports ?? []).map((p) => [p.id, p.name])),
  }
}

function buildTransport(
  row: TransportRow,
  names: { carriers: Map<string, string>; ports: Map<string, string> },
): ShipmentGroupTransport {
  return {
    carrierId: row.carrier_company_id,
    carrierName: row.carrier_company_id
      ? (names.carriers.get(row.carrier_company_id) ?? 'Naviera')
      : null,
    originPortId: row.origin_port_id,
    originPortName: row.origin_port_id
      ? (names.ports.get(row.origin_port_id) ?? 'Puerto')
      : null,
    destinationPortId: row.destination_port_id,
    destinationPortName: row.destination_port_id
      ? (names.ports.get(row.destination_port_id) ?? 'Puerto')
      : null,
    departedAt: row.departed_at,
    eta: row.eta,
  }
}

/** Las filas de transporte de estas referencias (las escrituras reales que devolvió la RPC). */
async function readTransportRows(
  supabase: SupabaseServerClient,
  refs: readonly string[],
): Promise<TransportRow[]> {
  if (refs.length === 0) {
    return []
  }
  const inList = `(${refs.map(quoteFilterValue).join(',')})`
  const { data, error } = await supabase
    .from('vehicle_transport')
    .select(TRANSPORT_SELECT)
    .filter('booking_reference', 'in', inList)
    .is('vehicle.deleted_at', null)
    .order('vehicle_id')
    .limit(API_MAX_ROWS)
    .returns<TransportRow[]>()
  if (error) {
    throw new Error(
      `No se pudieron leer los vehículos de los embarques: ${error.message}`,
    )
  }
  return data ?? []
}

function distinctNames(values: (string | null)[]): string[] {
  return [...new Set(values.filter((v): v is string => v != null))].sort(
    (a, b) => a.localeCompare(b, 'es'),
  )
}

/**
 * La hoja de embarques (`/logistica/embarques`): una página de **grupos**, en dos lecturas, la
 * segunda acotada a lo que trajo la primera (.claude/rules/datos.md, «Acotar una query de seguimiento…»):
 *
 *  1. `vehicle_shipment_groups` (RPC `INVOKER`, la RLS manda): una fila por referencia, paginada
 *     **por grupo**, con sólo los vehículos de las fases que se miran.
 *  2. El transporte de **esas** referencias (`booking_reference in (…)`, las escrituras reales que
 *     devolvió la RPC), con su vehículo embebido: para nombrar la naviera y los puertos de cada
 *     tarjeta.
 */
export async function getShipmentGroupsData(
  searchParams: FilterSearchParams,
  page: number,
): Promise<ShipmentGroupsData> {
  const filters = parseShipmentGroupFilters(searchParams)
  const states = await getVehicleStateOptions()
  const stateIds = visibleGroupStateIds(filters, states)
  const options: VehicleStateOption[] = states.map(
    ({ allowsContainerAssignment: _allows, ...s }) => s,
  )
  const empty = (): ShipmentGroupsData => ({
    groups: [],
    total: 0,
    page,
    pageSize: SHIPMENT_GROUPS_PAGE_SIZE,
    states: options,
    truncated: false,
  })
  if (stateIds.length === 0) {
    return empty()
  }

  const supabase = await createClient()
  const { data: groupRows, error } = await supabase.rpc(
    'vehicle_shipment_groups',
    {
      p_state_ids: stateIds,
      // Sin búsqueda, `%` (todo): la RPC también acepta NULL, pero los tipos no.
      p_pattern: shipmentGroupPattern(filters) ?? '%',
      p_limit: SHIPMENT_GROUPS_PAGE_SIZE,
      p_offset: (page - 1) * SHIPMENT_GROUPS_PAGE_SIZE,
    },
  )
  if (error) {
    throw new Error(`No se pudo leer la hoja de embarques: ${error.message}`)
  }
  const groups = groupRows ?? []
  if (groups.length === 0) {
    return empty()
  }

  const rows = await readTransportRows(supabase, [
    ...new Set(groups.flatMap((g) => g.refs)),
  ])
  const names = await readNames(supabase, rows)
  const shown = new Set(stateIds)
  const byKey = new Map<string, TransportRow[]>()
  for (const row of rows) {
    if (
      row.booking_reference == null ||
      row.vehicle?.current_state_id == null ||
      !shown.has(row.vehicle.current_state_id)
    ) {
      continue
    }
    const key = shipmentGroupKey(row.booking_reference)
    byKey.set(key, [...(byKey.get(key) ?? []), row])
  }

  const result: ShipmentGroupSummary[] = groups.map((g) => {
    const mine = byKey.get(shipmentGroupKey(g.reference)) ?? []
    const transports = mine.map((r) => buildTransport(r, names))
    return {
      reference: g.reference.trim(),
      vehicleCount: g.vehicle_count,
      firstDeparted: g.first_departed,
      lastDeparted: g.last_departed,
      firstEta: g.first_eta,
      lastEta: g.last_eta,
      editableCount: g.editable_count,
      carrierNames: distinctNames(transports.map((t) => t.carrierName)),
      originPortNames: distinctNames(transports.map((t) => t.originPortName)),
      destinationPortNames: distinctNames(
        transports.map((t) => t.destinationPortName),
      ),
    }
  })

  return {
    groups: result,
    total: Number(groups[0]?.total_count ?? 0),
    page,
    pageSize: SHIPMENT_GROUPS_PAGE_SIZE,
    states: options,
    truncated: rows.length >= API_MAX_ROWS,
  }
}

/**
 * El detalle de un embarque (`/logistica/embarques/grupo?ref=…`): todos los vehículos que quien
 * mira ve con esa referencia, de cualquier fase, con su transporte y su contenedor. `null` si no
 * ve ninguno (la página manda a la lista).
 *
 * La fila del grupo sale de la misma RPC que la hoja (todas las fases), buscada por la referencia:
 * trae las escrituras reales (`refs`), cuántos están en curso y la clave del `PT409`. El `ILIKE`
 * es por contener y el grupo se elige después por su clave exacta, así que una referencia con
 * espacios de más también llega a su grupo.
 */
export async function getShipmentGroupDetail(
  reference: string,
): Promise<ShipmentGroupDetail | null> {
  const key = shipmentGroupKey(reference)
  if (key === '') {
    return null
  }
  const states = await getVehicleStateOptions()
  const supabase = await createClient()
  const { data: groupRows, error } = await supabase.rpc(
    'vehicle_shipment_groups',
    {
      p_state_ids: states.map((s) => s.id),
      p_pattern: `%${escapeLikePattern(reference.trim())}%`,
      p_limit: 100,
      p_offset: 0,
    },
  )
  if (error) {
    throw new Error(`No se pudo leer el embarque: ${error.message}`)
  }
  const group = (groupRows ?? []).find(
    (g) => shipmentGroupKey(g.reference) === key,
  )
  if (!group) {
    return null
  }

  const rows = await readTransportRows(supabase, group.refs)
  const names = await readNames(supabase, rows)
  const stateById = new Map(states.map((s) => [s.id, s]))

  const vehicles: ShipmentGroupVehicle[] = rows.flatMap((row) => {
    const v = row.vehicle
    if (!v || row.booking_reference == null) {
      return []
    }
    if (shipmentGroupKey(row.booking_reference) !== key) {
      return []
    }
    const state = v.current_state_id
      ? stateById.get(v.current_state_id)
      : undefined
    return [
      {
        entityVehicleId: v.id,
        vehicleId: v.id,
        lot: v.lot,
        name: v.name,
        currentStateId: v.current_state_id,
        currentStateName: state?.name ?? null,
        currentStateColor: state?.color ?? null,
        containerNumber: row.container_number?.trim() || null,
        isFinal: state?.isFinal ?? false,
        transport: buildTransport(row, names),
      },
    ]
  })
  if (vehicles.length === 0) {
    return null
  }
  vehicles.sort(
    (a, b) => a.name.localeCompare(b.name, 'es') || a.lot.localeCompare(b.lot),
  )

  return {
    reference: group.reference.trim(),
    vehicles,
    editableCount: group.editable_count,
    lastUpdatedAt: group.last_updated_at,
    outOfScopeVehicles: await outOfScopeInCourse(supabase, vehicles),
    lockedVehicles: lockedGroupVehicles(
      vehicles.map((v) => ({
        id: v.vehicleId,
        name: v.name,
        lot: v.lot,
        stateId: v.currentStateId,
      })),
      stateById,
    ),
  }
}

/**
 * Los vehículos EN CURSO del grupo que quien mira ve y están fuera de su alcance de logística
 * (`can_access_vehicle_logistics`). La lectura de `vehicle_transport` los deja a la vista (p. ej. a
 * un rol con `parts.project.read`: su vehículo con proyecto), pero `set_vehicle_shipment_transport`
 * exige tener a su alcance TODOS los en curso del grupo, así que cada uno traba «Editar transporte».
 *
 * Con `logistics.read.all` no hay nadie fuera de alcance. Sin ella se mira cuáles de los ids del
 * grupo —ya un conjunto chico y cerrado— están en `logistics_vehicles_scoped`, que es el alcance
 * de quien mira resuelto en SQL: el resto está fuera. Los que ni siquiera se ven no están en las
 * filas, así que no se pueden contar acá: de esos habla el mensaje de la base al guardar.
 */
export async function outOfScopeInCourse(
  supabase: SupabaseServerClient,
  vehicles: readonly ShipmentGroupVehicle[],
): Promise<ShipmentGroupOutOfScopeVehicle[]> {
  const inCourse = vehicles.filter((v) => !v.isFinal)
  if (inCourse.length === 0 || (await getLogisticsReadsAll())) {
    return []
  }
  const { data, error } = await supabase
    .from('logistics_vehicles_scoped')
    .select('id')
    .in(
      'id',
      inCourse.map((v) => v.vehicleId),
    )
  if (error) {
    throw new Error(`No se pudo leer tu alcance: ${error.message}`)
  }
  const mine = new Set((data ?? []).map((r) => r.id))
  return inCourse
    .filter((v) => !mine.has(v.vehicleId))
    .map((v) => ({ id: v.vehicleId, name: v.name, lot: v.lot }))
}

/** Las fases activas de USA, completas: el selector de destino de «Marcar llegó» las recibe así. */
export async function getActiveVehicleStates(): Promise<VehicleState[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('vehicle_states')
    .select('*')
    .eq('is_active', true)
    .order('sort_order')
    .returns<VehicleState[]>()
  if (error) {
    throw new Error(`No se pudieron leer las fases: ${error.message}`)
  }
  return data ?? []
}

/**
 * Las aristas del grafo USA que salen de estas fases: lo que «Marcar llegó» necesita para ofrecer
 * sólo los destinos a los que el flujo deja ir (`offeredTargetStates`).
 */
export async function getVehicleTransitionsFrom(
  stateIds: readonly string[],
): Promise<{ from_state_id: string; to_state_id: string }[]> {
  if (stateIds.length === 0) {
    return []
  }
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('vehicle_state_transitions')
    .select('from_state_id, to_state_id')
    .in('from_state_id', [...stateIds])
  if (error) {
    throw new Error(`No se pudo leer el grafo de fases: ${error.message}`)
  }
  return data ?? []
}

/**
 * A dónde lleva un enlace viejo a `/logistica/embarques/<id>` (una notificación, un marcador, el
 * 308 de `/logistica/fase/…/embarque/<id>`): la referencia del embarque congelado, si la tiene y
 * quien mira lo ve. `shipments` sólo se LEE —está congelada— y no se proyecta en ninguna pantalla:
 * es el puente para llegar al grupo equivalente.
 */
export async function getLegacyShipmentReference(
  shipmentId: string,
): Promise<string | null> {
  if (!isLegacyShipmentId(shipmentId)) {
    return null
  }
  const supabase = await createClient()
  const { data } = await supabase
    .from('shipments')
    .select('reference')
    .eq('id', shipmentId)
    .maybeSingle()
  const ref = data?.reference?.trim()
  return ref ? ref : null
}

/**
 * El destino de un enlace viejo a un embarque de `shipments` (por su id): la página del grupo de su
 * referencia, o la hoja de embarques si no tiene referencia, no existe o quien mira no lo ve. La
 * página del grupo, a su vez, manda a la hoja si nadie del grupo se ve.
 */
export async function legacyShipmentHref(shipmentId: string): Promise<string> {
  const reference = await getLegacyShipmentReference(shipmentId)
  return reference ? shipmentGroupHref(reference) : '/logistica/embarques'
}

const legacyReferenceOf = cache(getLegacyShipmentReference)

/**
 * El valor de `?embarque=` listo para filtrar: una URL vieja con el id de un
 * embarque de la entidad congelada (`?embarque=<uuid>`: un marcador, un enlace,
 * la memoria de filtros) se TRADUCE a la referencia de ese embarque
 * (`shipments.reference`, que sigue leyéndose sólo para esto), y si el id no
 * existe, no tiene referencia o quien mira no lo ve, se IGNORA (`null`). Lo que
 * no es un uuid pasa tal cual. La decisión es `resolveShipmentRef()` (pura).
 *
 * Cacheada por request: una pantalla trae La cadena, el resumen y la lista, y
 * las tres preguntan por el mismo valor.
 */
export async function resolveLegacyShipmentParam(
  param: string | null,
): Promise<string | null> {
  if (param == null || !isLegacyShipmentId(param)) {
    return param
  }
  return resolveShipmentRef(param, await legacyReferenceOf(param.trim()))
}

/**
 * `parseLogisticsFilters()` + la traducción del `?embarque=` viejo: el ÚNICO
 * punto del servidor por el que pasan los filtros de logística (La cadena y su
 * «Cargar más», la lista de la que cuelgan «¿Dónde está?» y las carpetas de
 * archivos, y Medición). `parseLogisticsFilters` queda puro y sincrónico; acá
 * es donde se le agrega la única lectura que necesita.
 */
export async function resolveLogisticsFilters(
  searchParams: FilterSearchParams,
): Promise<LogisticsFilters> {
  const filters = parseLogisticsFilters(searchParams)
  if (!isLegacyShipmentId(filters.shipmentRef)) {
    return filters
  }
  return {
    ...filters,
    shipmentRef: await resolveLegacyShipmentParam(filters.shipmentRef),
  }
}
