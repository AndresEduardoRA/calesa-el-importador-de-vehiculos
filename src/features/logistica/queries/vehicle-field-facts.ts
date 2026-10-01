import 'server-only'

import type { createClient } from '@/lib/supabase/server'
import { isVehicleFieldSet } from '../lib/vehicle-field-status'

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

/**
 * Para cada vehículo de `vehicleIds`, un predicado "¿este field_key está
 * cargado?" (A5b, docs/repuestos-y-flujos.md §2.2). Dos queries acotadas a
 * los ids pedidos (CLAUDE.md, "Acotar una query de seguimiento a los ids de
 * una página ya paginada") — `vehicle_transport` puede no tener fila para
 * alguno (1:1 opcional, §3.1): `isVehicleFieldSet` ya sabe tratar eso como
 * "no cargado" para cualquier `transport.*`.
 */
export async function getVehicleFieldFacts(
  supabase: SupabaseServerClient,
  vehicleIds: string[],
): Promise<Map<string, (fieldKey: string) => boolean>> {
  const out = new Map<string, (fieldKey: string) => boolean>()
  if (vehicleIds.length === 0) {
    return out
  }

  const [{ data: vehicles }, { data: transports }] = await Promise.all([
    supabase
      .from('vehicles')
      .select('id, vin, current_lead_id')
      .in('id', vehicleIds),
    supabase
      .from('vehicle_transport')
      .select(
        'vehicle_id, carrier_company_id, origin_port_id, destination_port_id, container_number, booking_reference, departed_at, eta',
      )
      .in('vehicle_id', vehicleIds),
  ])

  const transportByVehicle = new Map(
    (transports ?? []).map((t) => [t.vehicle_id, t]),
  )

  for (const v of vehicles ?? []) {
    const transport = transportByVehicle.get(v.id) ?? null
    out.set(v.id, (fieldKey: string) =>
      isVehicleFieldSet(fieldKey, transport, v),
    )
  }

  return out
}
