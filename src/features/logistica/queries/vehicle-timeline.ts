import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import {
  buildVehicleTimeline,
  type RawNote,
  type TimelineEntry,
} from '../lib/vehicle-timeline'

/** Tope de filas por lectura: el bloc de un vehículo no se acerca. */
const MAX_ROWS = 500

export interface VehicleTimeline {
  vehicleId: string
  /** Lo más nuevo arriba. */
  entries: TimelineEntry[]
  /** Quien mira: la pantalla marca como «mías» las notas que puede editar. */
  currentUserId: string | null
}

/**
 * La línea de tiempo de un vehículo USA para `/logistica/vehiculo/[id]` (S1): los
 * cambios de fase con su nota y las notas sueltas, con sus documentos. Todo por la
 * RLS de quien mira: `vehicle_notes` se lee como `vehicle_documents`
 * (`logistics.read.all` o `can_access_vehicle_logistics`) y un vehículo en la
 * papelera no devuelve nada.
 *
 * **Los documentos viajan embebidos** (`vehicle_note_documents → vehicle_documents`)
 * y no por un `.in('note_id', ids)`: una lista de ids armada en TypeScript es la
 * receta del `414 URI Too Long` de CLAUDE.md. Un documento borrado
 * (`delete_vehicle_document`) lo esconde la RLS de `vehicle_documents` y llega
 * `null`: se descarta. El archivo no se firma acá; la pantalla pide su URL al abrirlo.
 *
 * **Las notas borradas se leen también** (la política de lectura no filtra
 * `deleted_at`): una nota de fase borrada tiene que tapar la del historial, y eso lo
 * decide `buildVehicleTimeline`, que descarta las demás.
 */
export async function getVehicleTimeline(
  vehicleId: string,
): Promise<VehicleTimeline> {
  const supabase = await createClient()

  const [history, notes, states, sessionUser] = await Promise.all([
    supabase
      .from('vehicle_state_history')
      .select('id, changed_at, from_state_id, to_state_id, note, changed_by')
      .eq('vehicle_id', vehicleId)
      .order('changed_at', { ascending: false })
      .limit(MAX_ROWS),
    supabase
      .from('vehicle_notes')
      .select(
        `id, history_id, body, created_by, created_at, updated_at, deleted_at,
         vehicle_note_documents(
           document:vehicle_documents(
             id, filename, mime_type, size_bytes, status, storage_path, created_at,
             document_type:document_types(name)
           )
         )`,
      )
      .eq('vehicle_id', vehicleId)
      .order('created_at', { ascending: false })
      .limit(MAX_ROWS),
    supabase.from('vehicle_states').select('id, name'),
    getSessionUser(supabase),
  ])
  if (history.error) {
    throw new Error(
      `No se pudo leer el historial del vehículo: ${history.error.message}`,
    )
  }
  if (notes.error) {
    throw new Error(
      `No se pudieron leer las notas del vehículo: ${notes.error.message}`,
    )
  }
  if (states.error) {
    throw new Error(`No se pudieron leer las fases: ${states.error.message}`)
  }

  const moves = (history.data ?? []).map((h) => ({
    id: h.id,
    changedAt: h.changed_at,
    fromStateId: h.from_state_id,
    toStateId: h.to_state_id,
    note: h.note,
    changedBy: h.changed_by,
  }))

  const rawNotes: RawNote[] = (notes.data ?? []).map((n) => ({
    id: n.id,
    historyId: n.history_id,
    body: n.body,
    createdAt: n.created_at,
    updatedAt: n.updated_at,
    createdBy: n.created_by,
    deletedAt: n.deleted_at,
    documents: n.vehicle_note_documents.flatMap((link) =>
      link.document == null
        ? []
        : [
            {
              id: link.document.id,
              filename: link.document.filename,
              mimeType: link.document.mime_type,
              sizeBytes: link.document.size_bytes,
              status: link.document.status,
              storagePath: link.document.storage_path,
              documentTypeName: link.document.document_type?.name ?? null,
              createdAt: link.document.created_at,
            },
          ],
    ),
  }))

  const authorIds = [
    ...new Set(
      [
        ...moves.map((m) => m.changedBy),
        ...rawNotes.map((n) => n.createdBy),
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

  const currentUserId = sessionUser?.id ?? null
  return {
    vehicleId,
    currentUserId,
    entries: buildVehicleTimeline({
      moves,
      notes: rawNotes,
      stateNames: new Map((states.data ?? []).map((s) => [s.id, s.name])),
      profileNames: new Map((profiles ?? []).map((p) => [p.id, p.full_name])),
      currentUserId,
    }),
  }
}
