import 'server-only'

import type { createClient } from '@/lib/supabase/server'
import { readWithRetry } from '@/lib/supabase/read-retry'
import {
  isVehicleFieldSet,
  type VehicleBodyworkFacts,
  type VehicleCustomsFacts,
  type VehicleFieldPredicate,
} from '../lib/vehicle-field-status'
import {
  groupWaitsByVehicle,
  type VehicleWaitFact,
  type VehicleWaitRow,
} from '../lib/vehicle-waits'

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

/**
 * Para cada vehículo de `vehicleIds`, un predicado "¿este field_key está
 * cargado?" (A5b, docs/repuestos-y-flujos.md §2.2). Dos queries acotadas a
 * los ids pedidos (CLAUDE.md, "Acotar una query de seguimiento a los ids de
 * una página ya paginada") — `vehicle_transport` puede no tener fila para
 * alguno (1:1 opcional, §3.1): `isVehicleFieldSet` ya sabe tratar eso como
 * "no cargado" para cualquier `transport.*`.
 *
 * Las dos claves de aduana (H8, `customs.*`) no se leen de las tablas de la
 * declaración: las decide la base en `vehicle_customs_facts()` (una sola
 * llamada por POST, acotada a los mismos ids), que contesta con el mismo
 * evaluador que la RPC de cambio de fase. Un fallo ahí no es «no tiene DUI»:
 * se reintenta una vez y, si sigue, lanza.
 *
 * Las tres de chapería (paso 3b, `bodywork.*`) tampoco se leen de las tablas: las decide
 * `vehicle_bodywork_facts()` (DEFINER, el gate de la logística del vehículo, sin oráculo), con el bit
 * de «Chapería pagada (umbral)» por cada umbral configurado. El predicado recibe el umbral del
 * requisito como segundo argumento.
 */
export async function getVehicleFieldFacts(
  supabase: SupabaseServerClient,
  vehicleIds: string[],
): Promise<Map<string, VehicleFieldPredicate>> {
  const out = new Map<string, VehicleFieldPredicate>()
  if (vehicleIds.length === 0) {
    return out
  }

  const [{ data: vehicles }, { data: transports }, customs, bodywork] =
    await Promise.all([
      supabase
        .from('vehicles')
        .select('id, vin, current_lead_id')
        .in('id', vehicleIds),
      supabase
        .from('vehicle_transport')
        .select(
          'vehicle_id, carrier_company_id, origin_port_id, destination_port_id, container_number, booking_reference, departed_at, eta, chile_arrived_at, workshop_arrived_at',
        )
        .in('vehicle_id', vehicleIds),
      readWithRetry('vehicle_customs_facts', () =>
        supabase.rpc('vehicle_customs_facts', { p_vehicle_ids: vehicleIds }),
      ),
      readWithRetry('vehicle_bodywork_facts', () =>
        supabase.rpc('vehicle_bodywork_facts', { p_vehicle_ids: vehicleIds }),
      ),
    ])

  const customsByVehicle = new Map<string, VehicleCustomsFacts>(
    (customs ?? []).map((c) => [
      c.vehicle_id,
      { has_dui: c.has_dui, taxes_paid: c.taxes_paid },
    ]),
  )
  const bodyworkByVehicle = new Map<string, VehicleBodyworkFacts>(
    (bodywork ?? []).map((b) => [
      b.vehicle_id,
      {
        has_budget: b.has_budget,
        has_shop: b.has_shop,
        threshold_met: (b.threshold_met ?? {}) as Record<string, boolean>,
      },
    ]),
  )
  const transportByVehicle = new Map(
    (transports ?? []).map((t) => [t.vehicle_id, t]),
  )

  for (const v of vehicles ?? []) {
    const transport = transportByVehicle.get(v.id) ?? null
    out.set(v.id, (fieldKey, thresholdPct) =>
      isVehicleFieldSet(
        fieldKey,
        transport,
        v,
        customsByVehicle.get(v.id),
        bodyworkByVehicle.get(v.id),
        thresholdPct,
      ),
    )
  }

  return out
}

/**
 * Para cada vehículo de `vehicleIds`, sus ESPERAS a repuestos (E2,
 * docs/flujos-por-origen.md §3.4, §3.6): lo que devuelve `vehicle_waits()`, acotada a los
 * ids pedidos (una sola llamada por POST: ninguna URL larga). Un vehículo sin ninguna
 * espera que aplique no está en el mapa, y un lector lo lee como «sin esperas» — que es lo
 * que hace la base (no aplica = se cumple sin mirar nada).
 *
 * La función es SECURITY DEFINER y devuelve **sólo números y el motivo ya redactado**: lee
 * los repuestos que quien mira puede no leer (un admin sin `parts.project.read` ve «llegaron
 * 2 de 3» y nada más). Su gate es el del vehículo (`can_access_vehicle_logistics`); sin
 * acceso, ninguna fila.
 *
 * Un fallo NO es «sin esperas»: se registra, se reintenta una vez y, si sigue, lanza (como
 * `getVehicleArrivals`). Mostrar «Listo para avanzar» porque la lectura falló sería exactamente
 * el error que esta lista existe para evitar.
 */
export async function getVehicleWaitFacts(
  supabase: SupabaseServerClient,
  vehicleIds: string[],
): Promise<Map<string, VehicleWaitFact[]>> {
  if (vehicleIds.length === 0) {
    return new Map()
  }
  const rows = await readWithRetry('vehicle_waits', () =>
    supabase
      .rpc('vehicle_waits', { p_vehicle_ids: vehicleIds })
      .returns<VehicleWaitRow[]>(),
  )
  return groupWaitsByVehicle(rows ?? [])
}
