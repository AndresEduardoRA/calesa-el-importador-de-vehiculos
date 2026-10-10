'use server'

import { revalidatePath } from 'next/cache'
import { formatInTimeZone } from 'date-fns-tz'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import { isRealIsoDate } from '../lib/item-fields'
import { denyUnlessCanEditParts } from '../queries/parts-permissions'
import type { ItemActionResult } from '../types'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_BODY = 2000

function refresh() {
  revalidatePath('/repuestos/proyectos/[id]', 'page')
}

/**
 * Agrega una nota a la bitácora de un repuesto, **con su propia fecha**
 * (`happenedOn`): así se cargan los comentarios del Excel, que cuentan algo que
 * pasó antes de hoy. No puede ser futura (una nota cuenta lo que ya pasó). Sin
 * fecha, hoy en la zona de Bolivia.
 */
export async function addPartItemNote(input: {
  itemId: string
  body: string
  happenedOn: string | null
}): Promise<ItemActionResult> {
  const denied = await denyUnlessCanEditParts()
  if (denied) {
    return { error: denied }
  }
  if (!UUID_RE.test(input.itemId)) {
    return { error: 'El repuesto no es válido. Recargá la página.' }
  }
  const body = input.body.trim()
  if (!body) {
    return { error: 'Escribí la nota.' }
  }
  if (body.length > MAX_BODY) {
    return { error: `La nota admite hasta ${MAX_BODY} caracteres.` }
  }
  const today = formatInTimeZone(new Date(), 'America/La_Paz', 'yyyy-MM-dd')
  const happenedOn = input.happenedOn?.trim() || today
  if (!isRealIsoDate(happenedOn)) {
    return { error: 'La fecha de la nota no es válida.' }
  }
  if (happenedOn > today) {
    return { error: 'La fecha de la nota no puede ser futura.' }
  }

  const supabase = await createClient()
  const user = await getSessionUser(supabase)

  const { error } = await supabase.from('part_item_notes').insert({
    item_id: input.itemId,
    body,
    happened_on: happenedOn,
    ...(user ? { created_by: user.id, updated_by: user.id } : {}),
  })
  if (error) {
    return { error: error.message }
  }

  refresh()
  return { ok: true }
}

/**
 * Borra **suavemente** una nota (`deleted_at`): sólo quien la escribió. La acción
 * filtra por autor y la base lo vuelve a exigir (`trg_part_item_notes_author`,
 * 42501): llamar a la API directo con la nota de otra persona tampoco la borra.
 */
export async function deletePartItemNote(
  noteId: string,
): Promise<ItemActionResult> {
  const denied = await denyUnlessCanEditParts()
  if (denied) {
    return { error: denied }
  }
  if (!UUID_RE.test(noteId)) {
    return { error: 'La nota no es válida. Recargá la página.' }
  }
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'Tu sesión venció. Volvé a entrar.' }
  }

  const { data, error } = await supabase
    .from('part_item_notes')
    .update({
      deleted_at: new Date().toISOString(),
      deleted_by: user.id,
      updated_by: user.id,
    })
    .eq('id', noteId)
    .eq('created_by', user.id)
    .is('deleted_at', null)
    .select('id')
  if (error) {
    return { error: error.message }
  }
  if (!data || data.length === 0) {
    return {
      error: 'No se borró: la nota ya no existe o no la escribiste vos.',
    }
  }

  refresh()
  return { ok: true }
}
