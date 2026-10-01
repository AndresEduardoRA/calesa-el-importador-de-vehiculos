import 'server-only'

import type { createClient } from '@/lib/supabase/server'

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

/** stateId destino -> documentos bloqueantes que exige esa fase. */
type RequirementsByState = Map<
  string,
  { document_type_id: string; name: string }[]
>

export interface BoardTransitionContext {
  /** Pares (from,to) disponibles entre las 12 fases de la cadena. */
  transitions: { from_state_id: string; to_state_id: string }[]
  transitionsFrom: Map<string, Set<string>>
  requirementsByState: RequirementsByState
}

/**
 * Grafo de transiciones + requisitos documentales bloqueantes de las fases de
 * la cadena. Dos queries acotadas a los ids de fase (24 filas como mucho en
 * `vehicle_states`).
 *
 * Vive en su propio archivo desde G11: nació dentro de `operations-board.ts`
 * para que la carga inicial del tablero y su "Cargar más" no divergieran, pero
 * el tablero se retiró y esto le sobrevivió con dos consumidores que no tienen
 * nada de kanban —`getLogisticsVehiclesList` (La cadena) y
 * `getEntityVehicleReadiness` (embarque y declaración)—. Que sea UNA función
 * sigue siendo el punto: el motivo de bloqueo que muestra una fila de La cadena
 * y el que muestra el preview de un lote se calculan con las mismas reglas.
 *
 * ⚠ `.eq('is_blocking', true)` es deliberado y es la mitad de la garantía de
 * §C.4: un requisito `is_blocking = false` —los cinco que sembró G3— no puede
 * frenar a nadie, porque no llega hasta acá.
 */
export async function getBoardTransitionContext(
  supabase: SupabaseServerClient,
  stateIds: string[],
): Promise<BoardTransitionContext> {
  const [{ data: transitionsRaw }, { data: requirementsRaw }] =
    await Promise.all([
      supabase
        .from('vehicle_state_transitions')
        .select('from_state_id, to_state_id')
        .in('from_state_id', stateIds)
        .in('to_state_id', stateIds),
      supabase
        .from('vehicle_state_requirements')
        .select(
          'state_id, document_type_id, is_blocking, document_type:document_types(name)',
        )
        .in('state_id', stateIds)
        .eq('is_blocking', true)
        .eq('kind', 'document'),
    ])
  const transitions = transitionsRaw ?? []

  const transitionsFrom = new Map<string, Set<string>>()
  for (const t of transitions) {
    const set = transitionsFrom.get(t.from_state_id) ?? new Set<string>()
    set.add(t.to_state_id)
    transitionsFrom.set(t.from_state_id, set)
  }

  const requirementsByState: RequirementsByState = new Map()
  for (const req of requirementsRaw ?? []) {
    // El filtro .eq('kind', 'document') ya lo garantiza; este != null solo
    // angosta el tipo (A5a, docs/repuestos-y-flujos.md §2.6).
    if (req.document_type_id == null) {
      continue
    }
    const docType = Array.isArray(req.document_type)
      ? req.document_type[0]
      : req.document_type
    const list = requirementsByState.get(req.state_id) ?? []
    list.push({
      document_type_id: req.document_type_id,
      name: docType?.name ?? 'Documento',
    })
    requirementsByState.set(req.state_id, list)
  }

  return { transitions, transitionsFrom, requirementsByState }
}
