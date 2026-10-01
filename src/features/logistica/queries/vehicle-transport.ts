import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { ContactOption } from '@/features/contactos/lib/contact-category-purpose'
import type { VehicleTransport } from '@/types/database'

export interface PortOption {
  id: string
  name: string
}

/** Opciones de naviera para editar + si hay una categoría marcada — mismo
 *  payload que `resolveContactOptionsByPurpose()`, ya resuelto en SQL por
 *  `vehicle_transport_contact_options` (gate: `logistics.transport.write`). */
export interface VehicleTransportCarrierOptions {
  options: ContactOption[]
  hasMarkedCategory: boolean
}

export interface VehicleTransportCardData {
  transport: VehicleTransport | null
  ports: PortOption[]
  /** Nombre de la naviera ya referenciada, aunque haya pasado a privada
   *  después (§3.4). `null` sin fila, sin naviera cargada o sin acceso. */
  carrier: ContactOption | null
  /** Sólo se pide (y sólo tiene sentido mostrar) con `logistics.transport.write`. */
  carrierOptions: VehicleTransportCarrierOptions | null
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

/** `ports: leer autenticado` es `USING (true)` — sin gap, sin RPC. */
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

async function getVehicleTransportCarrierOptions(): Promise<VehicleTransportCarrierOptions> {
  const supabase = await createClient()
  const { data } = await supabase.rpc('vehicle_transport_contact_options', {
    p_purpose: 'naviera',
  })
  return (
    (data as unknown as VehicleTransportCarrierOptions | null) ?? {
      options: [],
      hasMarkedCategory: false,
    }
  )
}

/**
 * Todo lo que necesita la tarjeta «Transporte», en una sola llamada desde
 * cada página (`/logistica/vehiculo/[id]`, `/vehiculos/usa/[id]`) — evita
 * duplicar la composición de `transport` + `ports` + las dos RPC de
 * contactos en los dos lugares que la montan.
 *
 * `carrierOptions` sólo se pide con `canWriteTransport`: la RPC exige
 * `logistics.transport.write` y fallaría para quien no la tiene — no tiene
 * sentido pedirla para una tarjeta de solo lectura.
 */
export async function getVehicleTransportCard(
  vehicleId: string,
  canWriteTransport: boolean,
): Promise<VehicleTransportCardData> {
  const [transport, ports, carrier, carrierOptions] = await Promise.all([
    getVehicleTransport(vehicleId),
    getPortOptions(),
    getVehicleTransportCarrier(vehicleId),
    canWriteTransport
      ? getVehicleTransportCarrierOptions()
      : Promise.resolve(null),
  ])

  return { transport, ports, carrier, carrierOptions }
}
