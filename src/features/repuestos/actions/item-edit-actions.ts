'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import type { Database } from '@/types/database'
import {
  coerceItemFieldValue,
  isInheritedTransportField,
  itemField,
  type ItemFieldValue,
} from '../lib/item-fields'
import { denyUnlessCanEditParts } from '../queries/parts-permissions'
import { getPartStates } from '../queries/part-states'
import type { ItemActionResult } from '../types'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type PartItemUpdate = Database['public']['Tables']['part_items']['Update']

function refresh() {
  revalidatePath('/repuestos')
  revalidatePath('/repuestos/proyectos/[id]', 'page')
}

/**
 * Guarda **un** campo de un repuesto (la celda de la hoja o el campo del drawer).
 * Se vuelve a validar acá según el tipo del campo (`coerceItemFieldValue`): lo
 * que manda el cliente no se confía.
 *
 * **Gana la última**: es un `UPDATE` de esa columna sin versión. Si dos personas
 * editan la misma celda, queda el valor de quien guardó último; la otra lo ve al
 * recargar (la hoja no avisa en vivo). Sólo se toca la columna editada, así que
 * dos personas que editan celdas **distintas** del mismo repuesto no se pisan.
 *
 * Un repuesto en una fase final **sigue siendo editable** en sus datos: la fase
 * decide qué se puede mover, no qué se puede corregir.
 */
export async function updatePartItemField(input: {
  itemId: string
  field: string
  value: ItemFieldValue
}): Promise<ItemActionResult> {
  const denied = await denyUnlessCanEditParts()
  if (denied) {
    return { error: denied }
  }
  const def = itemField(input.field)
  if (!def || !UUID_RE.test(input.itemId)) {
    return { error: 'El cambio no es válido. Recargá la página.' }
  }
  const coerced = coerceItemFieldValue(def, input.value)
  if (!coerced.ok) {
    return { error: coerced.error }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const payload = {
    [def.column]: coerced.value,
    ...(user ? { updated_by: user.id } : {}),
  } as PartItemUpdate

  const { data, error } = await supabase
    .from('part_items')
    .update(payload)
    .eq('id', input.itemId)
    .select('id')
  if (error) {
    // T2: un repuesto que viaja con su vehículo no lleva transporte propio (un CHECK de
    // la base: hay una sola fuente). El mensaje crudo del CHECK no le dice nada a nadie.
    if (
      error.code === '23514' &&
      isInheritedTransportField(def.key) &&
      error.message.includes('part_items_transport_follows_empty_chk')
    ) {
      return { error: TRAVELS_WITH_VEHICLE_MESSAGE }
    }
    return { error: error.message }
  }
  if (!data || data.length === 0) {
    return {
      error:
        'No se guardó: el repuesto ya no existe o no tenés permiso para editarlo.',
    }
  }

  refresh()
  return { ok: true }
}

const TRAVELS_WITH_VEHICLE_MESSAGE =
  'Este repuesto viaja con su vehículo: su transporte se carga en la ficha del vehículo. Para cargar uno propio, separalo del vehículo.'

/**
 * Hace que un repuesto **viaje con el vehículo** de su proyecto, o lo separa
 * (docs/flujos-por-origen.md §5.4). No hay regla acá: lo hace la base.
 *
 *  · `vehicle`: el repuesto usa el transporte del vehículo —naviera, puertos,
 *    contenedor, salida y llegada estimada— y **lo lee, no lo copia**: si cambia la
 *    llegada estimada del vehículo, cambia la del repuesto. Un proyecto sin vehículo
 *    del sistema (externo o venta suelta) no puede (`23514`, con su mensaje). Las seis
 *    columnas propias se vacían en la misma escritura.
 *  · `own`: lo separa y **copia el transporte vigente del vehículo** como punto de
 *    partida, para que lo propio no empiece vacío.
 *
 * Sólo se toca la columna `transport_follows`: dos personas que editan cosas distintas
 * del mismo repuesto no se pisan. Pide `parts.project.write` (la RLS de `part_items`).
 */
export async function setPartItemTransportFollows(input: {
  itemId: string
  follows: 'own' | 'vehicle'
}): Promise<ItemActionResult> {
  const denied = await denyUnlessCanEditParts()
  if (denied) {
    return { error: denied }
  }
  if (
    !UUID_RE.test(input.itemId) ||
    (input.follows !== 'own' && input.follows !== 'vehicle')
  ) {
    return { error: 'El cambio no es válido. Recargá la página.' }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { data, error } = await supabase
    .from('part_items')
    .update({
      transport_follows: input.follows,
      ...(user ? { updated_by: user.id } : {}),
    })
    .eq('id', input.itemId)
    .select('id')
  if (error) {
    return { error: error.message }
  }
  if (!data || data.length === 0) {
    return {
      error:
        'No se guardó: el repuesto ya no existe o no tenés permiso para editarlo.',
    }
  }

  refresh()
  return { ok: true }
}

/**
 * Agrega un repuesto al proyecto: **entra en la fase inicial** (§6.8). Con una
 * sola fase inicial activa no hay nada que elegir; con más de una el alta pide
 * cuál (`stateId`), y sin ninguna no se puede crear (hay que armar el flujo
 * primero). La política de la tabla vuelve a exigir «inicial y activa».
 */
export async function createPartItem(input: {
  projectId: string
  description: string
  stateId: string | null
}): Promise<ItemActionResult> {
  const denied = await denyUnlessCanEditParts()
  if (denied) {
    return { error: denied }
  }
  if (!UUID_RE.test(input.projectId)) {
    return { error: 'El proyecto no es válido. Recargá la página.' }
  }
  const descriptionDef = itemField('description')
  if (!descriptionDef) {
    return { error: 'El campo no es válido.' }
  }
  const description = coerceItemFieldValue(descriptionDef, input.description)
  if (!description.ok) {
    return { error: description.error }
  }

  const initials = (await getPartStates()).filter(
    (s) => s.isInitial && s.isActive,
  )
  let stateId: string
  if (initials.length === 0) {
    return {
      error:
        'El flujo de repuestos no tiene una fase inicial activa: configurala en Flujo de fases antes de cargar repuestos.',
    }
  } else if (initials.length === 1) {
    stateId = initials[0]!.id
  } else {
    const chosen = initials.find((s) => s.id === input.stateId)
    if (!chosen) {
      return { error: 'Elegí la fase en la que entra el repuesto.' }
    }
    stateId = chosen.id
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { data, error } = await supabase
    .from('part_items')
    .insert({
      project_id: input.projectId,
      description: String(description.value),
      current_state_id: stateId,
      ...(user ? { created_by: user.id, updated_by: user.id } : {}),
    })
    .select('id')
    .single()
  if (error) {
    return { error: error.message }
  }

  refresh()
  return { ok: true, id: data.id }
}

/**
 * Borra un repuesto **que no dejó rastro** (`delete_part_item`): con algún
 * cambio de fase o alguna nota en su historial la base lo rechaza con un mensaje
 * legible y el repuesto se mueve a una fase final en vez de borrarse.
 */
export async function deletePartItem(
  itemId: string,
): Promise<ItemActionResult> {
  const denied = await denyUnlessCanEditParts()
  if (denied) {
    return { error: denied }
  }
  if (!UUID_RE.test(itemId)) {
    return { error: 'El repuesto no es válido. Recargá la página.' }
  }
  const supabase = await createClient()
  const { error } = await supabase.rpc('delete_part_item', { p_id: itemId })
  if (error) {
    return { error: error.message }
  }
  refresh()
  return { ok: true }
}
