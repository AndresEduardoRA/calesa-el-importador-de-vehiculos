'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { denyUnlessCanAdvanceParts } from '../queries/parts-permissions'
import { toMoveOutcomes } from '../lib/batch-move'
import { conflictFlag } from '@/lib/db-conflict'
import type { ItemActionResult, MoveItemsResult } from '../types'

/** Tope de repuestos por lote: lo que una persona selecciona a mano en una hoja. */
const MAX_BATCH = 200
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_NOTE = 1000

/**
 * Mueve varios repuestos a una misma fase, **ítem por ítem**
 * (`change_part_items_state`): cada uno corre en su propio sub-bloque, así que
 * los que fallan —sin transición, sin un requisito, con un rol que no alcanza,
 * o movidos por otra persona (PT409)— no frenan a los demás, y la RPC devuelve
 * una fila por ítem con su SQLSTATE y su motivo.
 *
 * `expectedStateIds` es **paralelo** a `itemIds`: la fase en la que cada
 * repuesto estaba **cuando la persona lo vio**. Es el bloqueo optimista: si
 * alguien lo movió mientras tanto, la RPC no lo mueve de nuevo y devuelve PT409
 * («alguien lo movió, recargá»), en vez de pisar el movimiento ajeno.
 *
 * Un fallo de la **llamada entera** (sin la clave, listas de otra longitud) vuelve
 * como `error` y ningún ítem se movió; un fallo **de un ítem** vuelve como dato
 * en `outcomes`. Doble candado: el de afuera falla rápido y en castellano; el de
 * adentro es la RPC (`parts.item.advance`, 42501).
 */
export async function moveItemsToState(input: {
  itemIds: string[]
  toStateId: string
  note: string | null
  expectedStateIds: string[]
}): Promise<MoveItemsResult> {
  const denied = await denyUnlessCanAdvanceParts()
  if (denied) {
    return { error: denied }
  }

  const { itemIds, toStateId, expectedStateIds } = input
  if (itemIds.length === 0) {
    return { error: 'Elegí al menos un repuesto.' }
  }
  if (itemIds.length > MAX_BATCH) {
    return { error: `Se pueden mover hasta ${MAX_BATCH} repuestos por vez.` }
  }
  if (
    expectedStateIds.length !== itemIds.length ||
    ![...itemIds, ...expectedStateIds, toStateId].every((id) =>
      UUID_RE.test(id),
    )
  ) {
    return { error: 'La selección no es válida. Recargá la hoja.' }
  }
  const note = input.note?.trim().slice(0, MAX_NOTE) || null

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('change_part_items_state', {
    p_item_ids: itemIds,
    p_to_state_id: toStateId,
    p_expected_state_ids: expectedStateIds,
    ...(note ? { p_note: note } : {}),
  })
  if (error) {
    return { error: error.message }
  }

  revalidatePath('/repuestos')
  return { outcomes: toMoveOutcomes(data ?? []) }
}

/**
 * Mueve **un** repuesto de fase (`change_part_item_state`), con su nota, desde la
 * hoja del proyecto o desde el drawer. La fase no se cambia editando una celda:
 * ésta es la única puerta, y la base evalúa transición, roles de la fase y
 * requisitos. Si la fase destino pide algo que falta, el error vuelve con **el
 * motivo de la base** («Faltan documentos obligatorios para…», «Falta: Naviera»…)
 * para mostrarlo tal cual.
 *
 * `expectedStateId` es la fase en la que la persona vio el repuesto: si otra lo
 * movió mientras tanto, la base da PT409 y vuelve `conflict: true` (se reconoce
 * por el código, no por el texto).
 */
export async function movePartItem(input: {
  itemId: string
  toStateId: string
  expectedStateId: string
  note: string | null
}): Promise<ItemActionResult> {
  const denied = await denyUnlessCanAdvanceParts()
  if (denied) {
    return { error: denied }
  }
  if (
    ![input.itemId, input.toStateId, input.expectedStateId].every((id) =>
      UUID_RE.test(id),
    )
  ) {
    return { error: 'El movimiento no es válido. Recargá la página.' }
  }
  const note = input.note?.trim().slice(0, MAX_NOTE) || null

  const supabase = await createClient()
  const { error } = await supabase.rpc('change_part_item_state', {
    p_item_id: input.itemId,
    p_to_state_id: input.toStateId,
    p_expected_state_id: input.expectedStateId,
    ...(note ? { p_note: note } : {}),
  })
  if (error) {
    return { error: error.message, ...conflictFlag(error) }
  }

  revalidatePath('/repuestos')
  revalidatePath('/repuestos/proyectos/[id]', 'page')
  return { ok: true }
}
