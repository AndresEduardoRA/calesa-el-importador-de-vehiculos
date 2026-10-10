'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import { VEHICLE_NOTE_MAX_BODY } from '../lib/vehicle-timeline'
import { getLogisticsPermissions } from '../queries/logistics-permissions'
import type { ActionResult } from '../types'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Tope de documentos por llamada: una nota no lleva un archivo entero de embarque. */
const MAX_ATTACH = 20

export type NoteActionResult = ActionResult & { noteId?: string }

function refresh() {
  revalidatePath('/logistica/vehiculo/[id]', 'page')
}

/** El cuerpo recortado, o el mensaje de por qué no sirve (misma regla que el CHECK de la tabla). */
function checkBody(raw: string): { body: string } | { error: string } {
  const body = raw.trim()
  if (!body) {
    return { error: 'Escribí la nota.' }
  }
  if (body.length > VEHICLE_NOTE_MAX_BODY) {
    return {
      error: `La nota admite hasta ${VEHICLE_NOTE_MAX_BODY} caracteres.`,
    }
  }
  return { body }
}

/**
 * Agrega una nota suelta al bloc de un vehículo USA (S1). Escribe quien ve la
 * logística del vehículo (`can_access_vehicle_logistics`, lo exige la RLS: acá no
 * hay una clave nueva). El autor y la fecha los pone la base: la action no manda
 * `created_by`, y aunque lo mandara la columna no tiene GRANT.
 *
 * Un vehículo en la papelera se distingue de «no tenés acceso» con una lectura
 * previa: la RLS de `vehicles` esconde los borrados, y el rechazo del INSERT (42501)
 * es el mismo en los dos casos.
 */
export async function addVehicleNote(input: {
  vehicleId: string
  body: string
}): Promise<NoteActionResult> {
  if (!UUID_RE.test(input.vehicleId)) {
    return { error: 'El vehículo no es válido. Recargá la página.' }
  }
  const checked = checkBody(input.body)
  if ('error' in checked) {
    return checked
  }

  const supabase = await createClient()
  const { data: vehicle, error: vehicleError } = await supabase
    .from('vehicles')
    .select('id')
    .eq('id', input.vehicleId)
    .maybeSingle()
  if (vehicleError) {
    return { error: vehicleError.message }
  }
  if (!vehicle) {
    return { error: 'El vehículo no existe o está en la papelera.' }
  }

  const { data, error } = await supabase
    .from('vehicle_notes')
    .insert({ vehicle_id: input.vehicleId, body: checked.body })
    .select('id')
    .single()
  if (error) {
    return {
      error:
        error.code === '42501'
          ? 'No tenés acceso a la logística de este vehículo.'
          : error.message,
    }
  }

  refresh()
  return { ok: true, noteId: data.id }
}

/**
 * Edita el texto de una nota: sólo quien la escribió. La acción filtra por autor y
 * la base lo vuelve a exigir (`trg_vehicle_notes_author`, 42501): llamar a la API
 * directo con la nota de otra persona tampoco la cambia. Una nota borrada no se
 * edita (23514). Sirve igual para la nota de un cambio de fase, que vive en la misma
 * tabla; `vehicle_state_history.note` no cambia.
 */
export async function updateVehicleNote(input: {
  noteId: string
  body: string
}): Promise<ActionResult> {
  if (!UUID_RE.test(input.noteId)) {
    return { error: 'La nota no es válida. Recargá la página.' }
  }
  const checked = checkBody(input.body)
  if ('error' in checked) {
    return checked
  }

  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'Tu sesión venció. Volvé a entrar.' }
  }

  const { data, error } = await supabase
    .from('vehicle_notes')
    .update({ body: checked.body })
    .eq('id', input.noteId)
    .eq('created_by', user.id)
    .is('deleted_at', null)
    .select('id')
  if (error) {
    return { error: error.message }
  }
  if (!data || data.length === 0) {
    return {
      error: 'No se guardó: la nota ya no existe o no la escribiste vos.',
    }
  }

  refresh()
  return { ok: true }
}

/**
 * Borra **suavemente** una nota (`deleted_at`): sólo quien la escribió, igual que
 * la edición. El documento que lleve NO se borra (sigue en la ficha del vehículo)
 * ni su vínculo. Si era la nota de un cambio de fase, el cambio queda sin nota en la
 * línea de tiempo; el historial conserva lo que se escribió.
 */
export async function deleteVehicleNote(noteId: string): Promise<ActionResult> {
  if (!UUID_RE.test(noteId)) {
    return { error: 'La nota no es válida. Recargá la página.' }
  }
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'Tu sesión venció. Volvé a entrar.' }
  }

  const { data, error } = await supabase
    .from('vehicle_notes')
    .update({ deleted_at: new Date().toISOString() })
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

/**
 * ¿Puede quien llama adjuntar documentos a una nota? Es `logistics.document.write`
 * (la misma clave que subir un documento). La pregunta existe para el navegador:
 * `saveNoteWithFiles` la hace ANTES de guardar nada, para no dejar una nota a
 * medias cuando de todos modos no se podría adjuntar. La RLS de
 * `vehicle_note_documents` lo exige igual.
 */
export async function canAttachVehicleNoteDocuments(): Promise<boolean> {
  const { canWriteDocuments } = await getLogisticsPermissions()
  return canWriteDocuments
}

/**
 * Vincula documentos del vehículo (ya subidos, `vehicle_documents` normales) a una
 * nota. Pide `logistics.document.write` además de ser el autor de la nota — la RLS
 * de `vehicle_note_documents` lo exige igual. Un documento va en a lo sumo una nota
 * y tiene que ser del mismo vehículo que ella.
 *
 * La subida del archivo NO pasa por acá (es desde el navegador: el límite de las
 * server actions es de 2 MB); ver `saveNoteWithFiles` / `attachFilesToNote`.
 */
export async function attachVehicleNoteDocuments(input: {
  noteId: string
  documentIds: string[]
}): Promise<ActionResult> {
  if (!UUID_RE.test(input.noteId)) {
    return { error: 'La nota no es válida. Recargá la página.' }
  }
  const documentIds = [...new Set(input.documentIds)]
  if (documentIds.length === 0) {
    return { error: 'No hay documentos para adjuntar.' }
  }
  if (documentIds.length > MAX_ATTACH) {
    return {
      error: `Se pueden adjuntar hasta ${MAX_ATTACH} documentos por vez.`,
    }
  }
  if (!documentIds.every((id) => UUID_RE.test(id))) {
    return { error: 'Un documento no es válido. Recargá la página.' }
  }

  const { canWriteDocuments } = await getLogisticsPermissions()
  if (!canWriteDocuments) {
    return { error: 'No tenés permiso para adjuntar documentos.' }
  }

  const supabase = await createClient()
  const { error } = await supabase.from('vehicle_note_documents').insert(
    documentIds.map((documentId) => ({
      note_id: input.noteId,
      document_id: documentId,
    })),
  )
  if (error) {
    if (error.code === '23505') {
      return { error: 'Alguno de esos documentos ya está adjunto a una nota.' }
    }
    if (error.code === '42501') {
      return {
        error:
          'No se pudo adjuntar: sólo quien escribió la nota puede adjuntarle documentos.',
      }
    }
    return { error: error.message }
  }

  refresh()
  return { ok: true }
}
