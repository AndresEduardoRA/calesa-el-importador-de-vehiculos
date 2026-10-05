import 'server-only'

import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { readWithRetry } from '@/lib/supabase/read-retry'
import type { ChinaRequirement, ChinaState, ChinaTransition } from '../types'

/**
 * Las fases del flujo China (activas y jubiladas), en el orden del flujo. Las lee quien tenga
 * sesión (`china_unit_states` es de lectura abierta a `authenticated`). `cache()` porque la hoja
 * las pide dos veces en el mismo request: para dibujar la fase de cada unidad y para el filtro y
 * el destino del lote.
 */
export const getChinaStates = cache(async (): Promise<ChinaState[]> => {
  const supabase = await createClient()
  // Un fallo no es «sin fases»: se registra, se reintenta una vez y, si sigue, lanza.
  const data = await readWithRetry('china_unit_states', () =>
    supabase
      .from('china_unit_states')
      .select(
        'id, name, color, is_initial, is_final, is_active, sort_order, allows_container_assignment',
      )
      .order('sort_order')
      .order('name')
      .order('id'),
  )
  return (data ?? []).map((s) => ({
    id: s.id,
    name: s.name,
    color: s.color,
    isInitial: s.is_initial,
    isFinal: s.is_final,
    isActive: s.is_active,
    sortOrder: s.sort_order,
    allowsContainerAssignment: s.allows_container_assignment,
  }))
})

/** Las transiciones permitidas entre fases. */
export const getChinaTransitions = cache(
  async (): Promise<ChinaTransition[]> => {
    const supabase = await createClient()
    const data = await readWithRetry('china_unit_state_transitions', () =>
      supabase
        .from('china_unit_state_transitions')
        .select('from_state_id, to_state_id'),
    )
    return (data ?? []).map((t) => ({
      fromStateId: t.from_state_id,
      toStateId: t.to_state_id,
    }))
  },
)

/** Lo que pide cada fase para entrar (documentos, datos y esperas). */
export const getChinaRequirements = cache(
  async (): Promise<ChinaRequirement[]> => {
    const supabase = await createClient()
    const data = await readWithRetry('china_unit_state_requirements', () =>
      supabase
        .from('china_unit_state_requirements')
        .select(
          'id, state_id, kind, field_key, wait_part_state_id, document_type_id, min_files, max_files, allowed_mime_types, is_blocking, china_document_types(name)',
        ),
    )
    return (data ?? []).flatMap((r) =>
      r.kind === 'field' || r.kind === 'wait' || r.kind === 'document'
        ? [
            {
              id: r.id,
              stateId: r.state_id,
              kind: r.kind,
              fieldKey: r.field_key,
              waitPartStateId: r.wait_part_state_id,
              documentTypeId: r.document_type_id,
              documentTypeName: r.china_document_types?.name ?? null,
              minFiles: r.min_files,
              maxFiles: r.max_files,
              allowedMimeTypes: r.allowed_mime_types,
              isBlocking: r.is_blocking,
            },
          ]
        : [],
    )
  },
)
