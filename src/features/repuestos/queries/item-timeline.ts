import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import { buildTimeline } from '../lib/item-timeline'
import { getPartStates } from './part-states'
import type { ItemTimeline, ProjectItem } from '../types'

/** Tope de filas por lectura: una bitácora de repuesto no se acerca. */
const MAX_ROWS = 500

/**
 * La línea de tiempo de un repuesto para su drawer (§6.3): los cambios de fase
 * (con su nota), las notas sueltas que no están borradas y el alta, mezclados
 * por fecha. Todo por la RLS de quien mira (`parts.project.read`); los nombres de
 * autores salen de `profiles` (lectura abierta a `authenticated`), acotados a
 * quienes aparecen.
 */
export async function getItemTimeline(
  item: Pick<ProjectItem, 'id' | 'createdAt' | 'createdBy'>,
): Promise<ItemTimeline> {
  const supabase = await createClient()

  const [history, notes, states, sessionUser] = await Promise.all([
    supabase
      .from('part_item_state_history')
      .select('id, changed_at, from_state_id, to_state_id, note, changed_by')
      .eq('item_id', item.id)
      .order('changed_at', { ascending: false })
      .limit(MAX_ROWS),
    supabase
      .from('part_item_notes')
      .select('id, body, happened_on, created_at, created_by')
      .eq('item_id', item.id)
      .is('deleted_at', null)
      .order('happened_on', { ascending: false })
      .limit(MAX_ROWS),
    getPartStates(),
    getSessionUser(supabase),
  ])
  if (history.error) {
    throw new Error(
      `No se pudo leer el historial del repuesto: ${history.error.message}`,
    )
  }
  if (notes.error) {
    throw new Error(
      `No se pudieron leer las notas del repuesto: ${notes.error.message}`,
    )
  }

  const moves = (history.data ?? []).map((h) => ({
    id: h.id,
    changedAt: h.changed_at,
    fromStateId: h.from_state_id,
    toStateId: h.to_state_id,
    note: h.note,
    changedBy: h.changed_by,
  }))
  const noteRows = (notes.data ?? []).map((n) => ({
    id: n.id,
    body: n.body,
    happenedOn: n.happened_on,
    createdAt: n.created_at,
    createdBy: n.created_by,
  }))

  const authorIds = [
    ...new Set(
      [
        item.createdBy,
        ...moves.map((m) => m.changedBy),
        ...noteRows.map((n) => n.createdBy),
      ].filter((id): id is string => id != null),
    ),
  ]
  const { data: profiles } =
    authorIds.length > 0
      ? await supabase
          .from('profiles')
          .select('id, full_name')
          .in('id', authorIds)
      : { data: [] }

  return {
    itemId: item.id,
    entries: buildTimeline({
      moves,
      notes: noteRows,
      createdAt: item.createdAt,
      createdBy: item.createdBy,
      stateNames: new Map(states.map((s) => [s.id, s.name])),
      profileNames: new Map((profiles ?? []).map((p) => [p.id, p.full_name])),
    }),
    currentUserId: sessionUser?.id ?? '',
  }
}
