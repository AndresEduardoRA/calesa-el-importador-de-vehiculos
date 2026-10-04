import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type {
  FlowConnectionsInput,
  FlowKind,
  FlowStateRef,
  IncomingWaitRow,
} from '@/features/configuracion/lib/flow-model'

/** `project.vehicle_arrived` («Llegó el vehículo», B5): la espera a la fase de llegada de un flujo de vehículos. */
const ARRIVAL_FIELD_KEY = 'project.vehicle_arrived'

/** Las columnas que `FlowStateRef` necesita de cualquiera de los tres catálogos de fases. */
interface StateRow {
  id: string
  name: string
  is_active: boolean
  is_final: boolean
  sort_order: number
  counts_as_parts_arrival?: boolean
}

/**
 * Una fase del otro extremo. `flow` se declara sólo cuando el flujo que mira tiene más de
 * uno al otro lado (Repuestos: USA y China); sin él es el `otherKind` de las conexiones.
 * Repuestos no tiene fase de llegada: la tienen los flujos de vehículos (`counts_as_parts_arrival`).
 */
function toRef(s: StateRow, flow?: FlowKind): FlowStateRef {
  return {
    id: s.id,
    name: s.name,
    isActive: s.is_active,
    isFinal: s.is_final,
    sortOrder: s.sort_order,
    countsAsArrival: s.counts_as_parts_arrival ?? false,
    ...(flow ? { flow } : {}),
  }
}

type Supabase = Awaited<ReturnType<typeof createClient>>

/** Las esperas de Repuestos hacia una fase de USA (`wait_vehicle_state_id`). */
async function partWaitsToUsa(supabase: Supabase): Promise<IncomingWaitRow[]> {
  const { data } = await supabase
    .from('part_state_requirements')
    .select('id, state_id, is_blocking, wait_vehicle_state_id')
    .eq('kind', 'wait')
    .not('wait_vehicle_state_id', 'is', null)
  return (data ?? []).map((w) => ({
    id: w.id,
    stateId: w.state_id,
    isBlocking: w.is_blocking,
    waitStateId: w.wait_vehicle_state_id,
  }))
}

/** Las esperas de Repuestos hacia una fase de China (`wait_china_state_id`, C6). */
async function partWaitsToChina(
  supabase: Supabase,
): Promise<IncomingWaitRow[]> {
  const { data } = await supabase
    .from('part_state_requirements')
    .select('id, state_id, is_blocking, wait_china_state_id')
    .eq('kind', 'wait')
    .not('wait_china_state_id', 'is', null)
  return (data ?? []).map((w) => ({
    id: w.id,
    stateId: w.state_id,
    isBlocking: w.is_blocking,
    waitStateId: w.wait_china_state_id,
  }))
}

/**
 * El otro extremo de las esperas de un flujo (E3, docs/flujos-por-origen.md §3.7): las
 * fases del OTRO flujo, para nombrar a qué espera cada fase de éste, y las esperas
 * suyas que nombran las de éste, para decir «la esperan N fases» y mostrar el bloque
 * «Conexiones» en los dos sentidos.
 *
 *  · **USA** mira Repuestos: sus fases y las esperas de Repuestos hacia USA
 *    (`wait_vehicle_state_id`) más las filas «Llegó el vehículo» (`project.vehicle_arrived`).
 *  · **China** (C6) mira Repuestos igual: las esperas de Repuestos hacia China
 *    (`wait_china_state_id`) más las mismas filas «Llegó el vehículo», que en una unidad
 *    esperan a la fase de llegada **de China**.
 *  · **Repuestos** mira **dos** flujos (C6): USA y China. Sus fases llegan marcadas con su
 *    flujo (`flow`), y las esperas entrantes son las de las dos tablas de requisitos de
 *    vehículos (`wait_part_state_id`), cada una con el suyo. Un proyecto está vinculado a un
 *    vehículo USA o a una unidad China, nunca a las dos, pero la configuración sí puede esperar
 *    a ambos.
 *
 * Se lee todo entero —catálogos de cardinalidad fija, una decena o dos de fases y de
 * requisitos— y **no por ids**: las tablas se leen con `authenticated` (`"…: leer"`,
 * `USING (true)`), así que quien sólo configura un flujo ve las esperas del otro sin
 * ninguna clave de más. Verlas no es editarlas: las escrituras pasan por las RPC de cada
 * flujo, con la clave de ese flujo.
 */
export async function getFlowConnectionsData(
  kind: FlowKind,
): Promise<FlowConnectionsInput> {
  const supabase = await createClient()

  if (kind === 'usa' || kind === 'china') {
    // Las fases de Repuestos y «Llegó el vehículo» (`project.vehicle_arrived`) son las mismas
    // para los dos flujos de vehículos; cambia la columna con la que Repuestos espera a cada uno.
    const [{ data: states }, { data: arrivals }, waits] = await Promise.all([
      supabase
        .from('part_states')
        .select('id, name, is_active, is_final, sort_order'),
      supabase
        .from('part_state_requirements')
        .select('id, state_id, is_blocking')
        .eq('kind', 'field')
        .eq('field_key', ARRIVAL_FIELD_KEY),
      kind === 'usa' ? partWaitsToUsa(supabase) : partWaitsToChina(supabase),
    ])

    return {
      otherKind: 'parts',
      otherStates: (states ?? []).map((s) => toRef(s)),
      incomingWaits: [
        ...waits,
        // «Llegó el vehículo»: no es una FK, espera a la fase de llegada de ESTE flujo.
        ...(arrivals ?? []).map((w): IncomingWaitRow => ({
          id: w.id,
          stateId: w.state_id,
          isBlocking: w.is_blocking,
          waitStateId: null,
        })),
      ],
    }
  }

  // Repuestos: USA y China.
  const [
    { data: usaStates },
    { data: chinaStates },
    { data: usaWaits },
    { data: chinaWaits },
  ] = await Promise.all([
    supabase
      .from('vehicle_states')
      .select(
        'id, name, is_active, is_final, sort_order, counts_as_parts_arrival',
      ),
    supabase
      .from('china_unit_states')
      .select(
        'id, name, is_active, is_final, sort_order, counts_as_parts_arrival',
      ),
    supabase
      .from('vehicle_state_requirements')
      .select('id, state_id, is_blocking, wait_part_state_id')
      .eq('kind', 'wait')
      .not('wait_part_state_id', 'is', null),
    supabase
      .from('china_unit_state_requirements')
      .select('id, state_id, is_blocking, wait_part_state_id')
      .eq('kind', 'wait')
      .not('wait_part_state_id', 'is', null),
  ])

  return {
    otherKind: 'usa',
    otherStates: [
      ...(usaStates ?? []).map((s) => toRef(s, 'usa')),
      ...(chinaStates ?? []).map((s) => toRef(s, 'china')),
    ],
    incomingWaits: [
      ...(usaWaits ?? []).map((w): IncomingWaitRow => ({
        id: w.id,
        stateId: w.state_id,
        isBlocking: w.is_blocking,
        waitStateId: w.wait_part_state_id,
        flow: 'usa',
      })),
      ...(chinaWaits ?? []).map((w): IncomingWaitRow => ({
        id: w.id,
        stateId: w.state_id,
        isBlocking: w.is_blocking,
        waitStateId: w.wait_part_state_id,
        flow: 'china',
      })),
    ],
  }
}
