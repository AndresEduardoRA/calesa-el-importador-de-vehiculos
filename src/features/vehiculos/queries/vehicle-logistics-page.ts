import 'server-only'

import { createClient } from '@/lib/supabase/server'
import {
  resolveStateTargets,
  type StateTargetTransition,
} from '@/features/vehiculos/lib/state-targets'
import { getStateRoleGrants } from '@/features/vehiculos/queries/state-role-grants'
import type { RoleSubjects } from '@/features/auth/lib/role-subjects'
import type { VehicleState, VehicleStateHistory } from '@/types/database'

/** Identidad mínima del vehículo para la cabecera del detalle logístico. */
export interface LogisticsPageVehicle {
  id: string
  lot: string
  name: string
  vin: string | null
  year: number | null
  current_state_id: string | null
  current_lead_id: string | null
  /** `leads.full_name` del cliente actual, o `null` sin cliente asignado (o
   *  sin acceso por RLS). Aplanado desde el embed `lead:leads(full_name)`
   *  para que quien consuma esto no tenga que repetir el
   *  `Array.isArray(...)` de todos los embeds de esta capa. */
  leadName: string | null
}

/** Fila cruda del `select`, antes de aplanar el embed de `leads`. */
interface RawLogisticsPageVehicleRow {
  id: string
  lot: string
  name: string
  vin: string | null
  year: number | null
  current_state_id: string | null
  current_lead_id: string | null
  // PostgREST puede devolver el embed como objeto o como array de uno según
  // cómo infiera la cardinalidad de la FK — mismo caso que
  // `document_type:document_types(...)` en `vehicle-logistics.ts`.
  lead: { full_name: string } | { full_name: string }[] | null
}

export interface VehicleLogisticsPageData {
  vehicle: LogisticsPageVehicle
  allStates: VehicleState[]
  currentState: VehicleState | null
  targets: VehicleState[]
  history: VehicleStateHistory[]
  /** stateId origen -> Set de stateId destino con transición configurada.
   *  Es el mismo `transitions` que ya se leía para `resolveStateTargets`,
   *  indexado para poder llamar a `nextBoardPhase()` (el riel de 3 fases y
   *  la tarjeta de decisión lo necesitan para elegir el camino feliz). */
  transitionsFrom: Map<string, Set<string>>
}

/**
 * Contexto de cabecera de `/logistica/vehiculo/{id}`: identidad, catálogo de
 * estados, timeline y destinos válidos.
 *
 * Es el equivalente adelgazado de `getVehicleDetailData` para la página de
 * detalle logístico: esa trae además leads, pagos, seguimientos, intereses,
 * reservas, historial de cotizaciones y el estimate — todo comercial, y nada
 * de eso se muestra acá. Los documentos, gastos y catálogos siguen viniendo de
 * `getVehicleLogisticsData`, sin tocar.
 *
 * Vive en `vehiculos` y no en `logistica` aunque solo la use una página de
 * logística: lee `vehicles`/`vehicle_states` y necesita `resolveStateTargets`
 * de `vehiculos/lib`. Meterla en `logistica` invertiría la dirección de
 * dependencia entre features que fija el README de `logistica`
 * (`vehiculos → logistica`, nunca al revés). La ruta vive en `src/app`, que sí
 * puede importar de cualquier feature.
 *
 * Devuelve `null` si el vehículo no existe o está borrado (la página resuelve
 * `notFound()`).
 */
export async function getVehicleLogisticsPageData(
  id: string,
  /** Roles reales y perspectiva (`getRoleSubjects()`): qué destinos ofrece
   *  «Cambiar estado». */
  subjects: RoleSubjects,
): Promise<VehicleLogisticsPageData | null> {
  const supabase = await createClient()

  const { data: rawVehicle } = await supabase
    .from('vehicles')
    .select(
      'id, lot, name, vin, year, current_state_id, current_lead_id, lead:leads(full_name)',
    )
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle<RawLogisticsPageVehicleRow>()

  if (!rawVehicle) {
    return null
  }

  const leadEmbed = Array.isArray(rawVehicle.lead)
    ? rawVehicle.lead[0]
    : rawVehicle.lead
  const vehicle: LogisticsPageVehicle = {
    id: rawVehicle.id,
    lot: rawVehicle.lot,
    name: rawVehicle.name,
    vin: rawVehicle.vin,
    year: rawVehicle.year,
    current_state_id: rawVehicle.current_state_id,
    current_lead_id: rawVehicle.current_lead_id,
    leadName: leadEmbed?.full_name ?? null,
  }

  const [{ data: states }, { data: transitions }, { data: history }, grants] =
    await Promise.all([
      supabase
        .from('vehicle_states')
        .select('*')
        .order('sort_order')
        .returns<VehicleState[]>(),
      supabase
        .from('vehicle_state_transitions')
        .select('id, from_state_id, to_state_id, allowed_roles')
        .returns<StateTargetTransition[]>(),
      supabase
        .from('vehicle_state_history')
        .select('*')
        .eq('vehicle_id', id)
        .order('changed_at', { ascending: false })
        .returns<VehicleStateHistory[]>(),
      getStateRoleGrants(),
    ])

  const allStates = states ?? []
  const currentState =
    allStates.find((st) => st.id === vehicle.current_state_id) ?? null

  const transitionsFrom = new Map<string, Set<string>>()
  for (const t of transitions ?? []) {
    const set = transitionsFrom.get(t.from_state_id) ?? new Set<string>()
    set.add(t.to_state_id)
    transitionsFrom.set(t.from_state_id, set)
  }

  return {
    vehicle,
    allStates,
    currentState,
    targets: resolveStateTargets({
      allStates,
      transitions: transitions ?? [],
      currentState,
      grants,
      subjects,
    }),
    history: history ?? [],
    transitionsFrom,
  }
}
