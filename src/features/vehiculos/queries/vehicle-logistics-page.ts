import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { resolveStateTargets } from '@/features/vehiculos/lib/state-targets'
import type {
  VehicleState,
  VehicleStateHistory,
  VehicleStateTransition,
} from '@/types/database'

/** Identidad mínima del vehículo para la cabecera del detalle logístico. */
export interface LogisticsPageVehicle {
  id: string
  lot: string
  name: string
  vin: string | null
  year: number | null
  current_state_id: string | null
}

export interface VehicleLogisticsPageData {
  vehicle: LogisticsPageVehicle
  allStates: VehicleState[]
  currentState: VehicleState | null
  targets: VehicleState[]
  history: VehicleStateHistory[]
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
  /** `roles.key` de la perspectiva activa (RBAC Fase 3: ya no es el enum). */
  role: string,
): Promise<VehicleLogisticsPageData | null> {
  const supabase = await createClient()

  const { data: vehicle } = await supabase
    .from('vehicles')
    .select('id, lot, name, vin, year, current_state_id')
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle<LogisticsPageVehicle>()

  if (!vehicle) {
    return null
  }

  const [{ data: states }, { data: transitions }, { data: history }] =
    await Promise.all([
      supabase
        .from('vehicle_states')
        .select('*')
        .order('sort_order')
        .returns<VehicleState[]>(),
      supabase
        .from('vehicle_state_transitions')
        .select('from_state_id, to_state_id')
        .returns<
          Pick<VehicleStateTransition, 'from_state_id' | 'to_state_id'>[]
        >(),
      supabase
        .from('vehicle_state_history')
        .select('*')
        .eq('vehicle_id', id)
        .order('changed_at', { ascending: false })
        .returns<VehicleStateHistory[]>(),
    ])

  const allStates = states ?? []
  const currentState =
    allStates.find((st) => st.id === vehicle.current_state_id) ?? null

  return {
    vehicle,
    allStates,
    currentState,
    targets: resolveStateTargets({
      allStates,
      transitions: transitions ?? [],
      currentState,
      role,
    }),
    history: history ?? [],
  }
}
