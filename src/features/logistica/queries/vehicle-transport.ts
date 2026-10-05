import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { ContactOption } from '@/features/contactos/lib/contact-category-purpose'
import type { FlowTransportOptions } from '@/features/configuracion/lib/flow-transport'
import { getFlowTransportOptions } from '@/features/configuracion/queries/flow-transport'
import type { PhaseLock } from '@/lib/phase-lock'
import type { VehicleTransport } from '@/types/database'

export interface PortOption {
  id: string
  name: string
}

export interface VehicleTransportCardData {
  transport: VehicleTransport | null
  /** TODOS los puertos, sólo para NOMBRAR lo guardado (también un puerto que ya no
   *  está en la oferta o no está disponible). Lo que se ofrece para elegir es
   *  `offer`. */
  ports: PortOption[]
  /** Nombre de la naviera ya referenciada, aunque haya pasado a privada
   *  después (§3.4). `null` sin fila, sin naviera cargada o sin acceso. */
  carrier: ContactOption | null
  /**
   * Lo que ofrecen HOY los selectores del flujo USA —puertos de origen, de destino
   * y navieras, según la oferta del flujo (`flow_transport_options('usa')`)—. Sólo
   * se pide (y sólo tiene sentido mostrar) con `logistics.transport.write`.
   */
  offer: FlowTransportOptions | null
  /** Los datos que la fase ACTUAL del vehículo pide como bloqueantes y por lo tanto no se pueden
   *  vaciar mientras siga en ella (H2). `null` sin fase o sin datos pedidos. */
  phaseLock: PhaseLock | null
}

/** La fila 1:1 de `vehicle_transport`, o `null` si no se cargó todavía o la
 *  RLS no la deja ver (vehículo en la papelera, sin acceso a su logística). */
export async function getVehicleTransport(
  vehicleId: string,
): Promise<VehicleTransport | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('vehicle_transport')
    .select('*')
    .eq('vehicle_id', vehicleId)
    .maybeSingle()
  return data
}

/** `ports: leer autenticado` es `USING (true)` — sin gap, sin RPC. Todos, para
 *  nombrar lo guardado; la oferta de los selectores va por `flow_transport_options`. */
export async function getPortOptions(): Promise<PortOption[]> {
  const supabase = await createClient()
  const { data } = await supabase.from('ports').select('id, name').order('name')
  return data ?? []
}

async function getVehicleTransportCarrier(
  vehicleId: string,
): Promise<ContactOption | null> {
  const supabase = await createClient()
  const { data } = await supabase.rpc('vehicle_transport_contact_name', {
    p_vehicle_id: vehicleId,
  })
  return data?.[0] ?? null
}

/**
 * Los datos que la fase ACTUAL del vehículo pide como bloqueantes (H2): salen de las filas de
 * `vehicle_state_requirements` de esa fase, no de una copia de la regla. El rechazo lo decide la
 * base (trigger `trg_*_phase_keep_*`); esto sólo deja avisar junto al campo antes de guardar.
 */
export async function getVehiclePhaseLock(
  vehicleId: string,
): Promise<PhaseLock | null> {
  const supabase = await createClient()
  const { data: vehicle } = await supabase
    .from('vehicles')
    .select('current_state_id')
    .eq('id', vehicleId)
    .maybeSingle()
  const stateId = vehicle?.current_state_id
  if (!stateId) {
    return null
  }
  const [{ data: state }, { data: requirements }] = await Promise.all([
    supabase
      .from('vehicle_states')
      .select('name')
      .eq('id', stateId)
      .maybeSingle(),
    supabase
      .from('vehicle_state_requirements')
      .select('field_key')
      .eq('state_id', stateId)
      .eq('kind', 'field')
      .eq('is_blocking', true),
  ])
  const fieldKeys = (requirements ?? []).flatMap((r) =>
    r.field_key ? [r.field_key] : [],
  )
  return state && fieldKeys.length > 0
    ? { phaseName: state.name, fieldKeys }
    : null
}

/**
 * Todo lo que necesita la tarjeta «Transporte», en una sola llamada desde
 * cada página (`/logistica/vehiculo/[id]`, `/vehiculos/usa/[id]`) — evita
 * duplicar la composición de `transport` + `ports` + la naviera guardada + la
 * oferta del flujo en los dos lugares que la montan.
 *
 * `offer` sólo se pide con `canWriteTransport`: la RPC exige
 * `logistics.transport.write` y fallaría para quien no la tiene — no tiene
 * sentido pedirla para una tarjeta de solo lectura.
 */
export async function getVehicleTransportCard(
  vehicleId: string,
  canWriteTransport: boolean,
): Promise<VehicleTransportCardData> {
  const [transport, ports, carrier, offer, phaseLock] = await Promise.all([
    getVehicleTransport(vehicleId),
    getPortOptions(),
    getVehicleTransportCarrier(vehicleId),
    canWriteTransport ? getFlowTransportOptions('usa') : Promise.resolve(null),
    // Sólo quien puede editar el transporte necesita el aviso.
    canWriteTransport ? getVehiclePhaseLock(vehicleId) : Promise.resolve(null),
  ])

  return { transport, ports, carrier, offer, phaseLock }
}
