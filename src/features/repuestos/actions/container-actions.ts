'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import { toMoveOutcomes } from '../lib/batch-move'
import { denyUnlessCanAdvanceParts } from '../queries/parts-permissions'
import type { ConfirmArrivalResult } from '../types'

/** Tope de repuestos por contenedor: lo que cabe en una hoja de llegada. */
const MAX_ITEMS = 200
const MAX_NOTE = 1000
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Confirma la llegada de un contenedor (`/repuestos/contenedores`, B8): mueve **por
 * lote** los repuestos que llegaron a la fase que eligió la persona
 * (`change_part_items_state`, la misma RPC del lote de `/repuestos`), cada uno con
 * la misma nota en su historial («Llegó en contenedor X, <fecha>», editable antes
 * de confirmar). Los que **no** llegaron no se tocan: quedan donde están, y si la
 * persona les escribió algo («no venía») queda como una **nota** de ese repuesto
 * (`part_item_notes`, la bitácora).
 *
 * El resultado se informa **ítem por ítem**, igual que el lote de B4a: cada repuesto
 * corre en su propio sub-bloque, los que fallan —sin transición, falta un requisito,
 * un rol que no alcanza o lo movió otra persona (PT409)— no frenan a los demás.
 * `expectedStateId` de cada uno es la fase en la que la persona lo vio.
 *
 * Mover pide `parts.item.advance` (la RPC lo vuelve a exigir, 42501). Las notas de
 * los que no llegaron piden `parts.project.write` (la RLS de las notas): si falta,
 * cada nota informa su motivo y lo movido no se deshace.
 */
export async function confirmContainerArrival(input: {
  toStateId: string
  note: string | null
  move: { itemId: string; expectedStateId: string }[]
  notes: { itemId: string; body: string }[]
}): Promise<ConfirmArrivalResult> {
  const denied = await denyUnlessCanAdvanceParts()
  if (denied) {
    return { error: denied }
  }

  if (input.move.length === 0) {
    return { error: 'Marcá al menos un repuesto que llegó.' }
  }
  if (input.move.length > MAX_ITEMS || input.notes.length > MAX_ITEMS) {
    return {
      error: `Se pueden confirmar hasta ${MAX_ITEMS} repuestos por vez.`,
    }
  }
  if (
    !UUID_RE.test(input.toStateId) ||
    !input.move.every(
      (m) => UUID_RE.test(m.itemId) && UUID_RE.test(m.expectedStateId),
    ) ||
    !input.notes.every((n) => UUID_RE.test(n.itemId))
  ) {
    return { error: 'La selección no es válida. Recargá la hoja.' }
  }
  const note = input.note?.trim().slice(0, MAX_NOTE) || null

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('change_part_items_state', {
    p_item_ids: input.move.map((m) => m.itemId),
    p_to_state_id: input.toStateId,
    p_expected_state_ids: input.move.map((m) => m.expectedStateId),
    ...(note ? { p_note: note } : {}),
  })
  if (error) {
    return { error: error.message }
  }

  const noteResults: NonNullable<ConfirmArrivalResult['noteResults']> = []
  if (input.notes.length > 0) {
    const user = await getSessionUser(supabase)
    for (const n of input.notes) {
      const body = n.body.trim().slice(0, MAX_NOTE)
      if (!body) {
        continue
      }
      const { error: noteError } = await supabase
        .from('part_item_notes')
        .insert({
          item_id: n.itemId,
          body,
          ...(user ? { created_by: user.id, updated_by: user.id } : {}),
        })
      noteResults.push(
        noteError
          ? { itemId: n.itemId, ok: false, error: noteError.message }
          : { itemId: n.itemId, ok: true },
      )
    }
  }

  revalidatePath('/repuestos')
  revalidatePath('/repuestos/contenedores')
  revalidatePath('/repuestos/proyectos/[id]', 'page')
  return { outcomes: toMoveOutcomes(data ?? []), noteResults }
}
