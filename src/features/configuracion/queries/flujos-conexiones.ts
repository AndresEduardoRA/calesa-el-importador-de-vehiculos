import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type {
  FlowConnectionsInput,
  FlowStateRef,
  IncomingWaitRow,
} from '@/features/configuracion/lib/flow-model'

/** `project.vehicle_arrived` («Llegó el vehículo», B5): la espera a la fase de llegada de USA. */
const ARRIVAL_FIELD_KEY = 'project.vehicle_arrived'

/**
 * El otro extremo de las esperas de un flujo (E3, docs/flujos-por-origen.md §3.7): las
 * fases del OTRO flujo, para nombrar a qué espera cada fase de éste, y las esperas
 * suyas que nombran las de éste, para decir «la esperan N fases» y mostrar el bloque
 * «Conexiones» en los dos sentidos.
 *
 * Hoy el otro flujo es el único con el que hay vínculo: USA mira Repuestos, Repuestos mira
 * USA y China mira Repuestos (C1: una fase de China puede esperar a una de Repuestos; la
 * espera de Repuestos hacia China y la vista de China desde Repuestos llegan con C6). Se
 * lee todo entero —catálogos de cardinalidad fija, una
 * decena o dos de fases y de requisitos— y **no por ids**: las dos tablas se leen con
 * `authenticated` (`"…: leer"`, `USING (true)`), así que quien sólo configura un flujo ve
 * las esperas del otro sin ninguna clave de más. Verlas no es editarlas: las escrituras
 * pasan por las RPC de cada flujo, con la clave de ese flujo.
 */
export async function getFlowConnectionsData(
  kind: 'usa' | 'china' | 'parts',
): Promise<FlowConnectionsInput> {
  const supabase = await createClient()

  if (kind === 'china') {
    // Las fases de Repuestos, para nombrar a qué espera cada fase de China. Ninguna espera
    // del otro flujo nombra una fase de China hasta C6 (`wait_china_state_id`): nada entra.
    const { data: states } = await supabase
      .from('part_states')
      .select('id, name, is_active, is_final, sort_order')
    return {
      otherKind: 'parts',
      otherStates: (states ?? []).map((s): FlowStateRef => ({
        id: s.id,
        name: s.name,
        isActive: s.is_active,
        isFinal: s.is_final,
        sortOrder: s.sort_order,
        countsAsArrival: false,
      })),
      incomingWaits: [],
    }
  }

  if (kind === 'usa') {
    const [{ data: states }, { data: waits }, { data: arrivals }] =
      await Promise.all([
        supabase
          .from('part_states')
          .select('id, name, is_active, is_final, sort_order'),
        supabase
          .from('part_state_requirements')
          .select('id, state_id, is_blocking, wait_vehicle_state_id')
          .eq('kind', 'wait')
          .not('wait_vehicle_state_id', 'is', null),
        supabase
          .from('part_state_requirements')
          .select('id, state_id, is_blocking')
          .eq('kind', 'field')
          .eq('field_key', ARRIVAL_FIELD_KEY),
      ])

    const incomingWaits: IncomingWaitRow[] = [
      ...(waits ?? []).map((w) => ({
        id: w.id,
        stateId: w.state_id,
        isBlocking: w.is_blocking,
        waitStateId: w.wait_vehicle_state_id,
      })),
      ...(arrivals ?? []).map((w) => ({
        id: w.id,
        stateId: w.state_id,
        isBlocking: w.is_blocking,
        waitStateId: null,
      })),
    ]
    return {
      otherKind: 'parts',
      otherStates: (states ?? []).map((s): FlowStateRef => ({
        id: s.id,
        name: s.name,
        isActive: s.is_active,
        isFinal: s.is_final,
        sortOrder: s.sort_order,
        // Repuestos no tiene fase de llegada: la tienen los flujos de vehículos.
        countsAsArrival: false,
      })),
      incomingWaits,
    }
  }

  const [{ data: states }, { data: waits }] = await Promise.all([
    supabase
      .from('vehicle_states')
      .select(
        'id, name, is_active, is_final, sort_order, counts_as_parts_arrival',
      ),
    supabase
      .from('vehicle_state_requirements')
      .select('id, state_id, is_blocking, wait_part_state_id')
      .eq('kind', 'wait')
      .not('wait_part_state_id', 'is', null),
  ])

  return {
    otherKind: 'usa',
    otherStates: (states ?? []).map((s): FlowStateRef => ({
      id: s.id,
      name: s.name,
      isActive: s.is_active,
      isFinal: s.is_final,
      sortOrder: s.sort_order,
      countsAsArrival: s.counts_as_parts_arrival,
    })),
    incomingWaits: (waits ?? []).map((w) => ({
      id: w.id,
      stateId: w.state_id,
      isBlocking: w.is_blocking,
      waitStateId: w.wait_part_state_id,
    })),
  }
}
