import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { ContactOption } from '@/features/contactos/lib/contact-category-purpose'
import type { FlowTransportOptions } from '@/features/configuracion/lib/flow-transport'
import { getFlowTransportOptions } from '@/features/configuracion/queries/flow-transport'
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
  const [transport, ports, carrier, offer] = await Promise.all([
    getVehicleTransport(vehicleId),
    getPortOptions(),
    getVehicleTransportCarrier(vehicleId),
    canWriteTransport ? getFlowTransportOptions('usa') : Promise.resolve(null),
  ])

  return { transport, ports, carrier, offer }
}
