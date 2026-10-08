import { uploadVehicleDocument } from '@/features/vehiculos/queries/vehicle-documents.client'
import {
  addVehicleNote,
  attachVehicleNoteDocuments,
  canAttachVehicleNoteDocuments,
} from '../actions/vehicle-note-actions'
import {
  describeNoteFilesOutcome,
  type FileFailure,
} from '../lib/vehicle-note-files'

export interface NoteFileInput {
  file: File
  /** Cada documento lleva su tipo, como cualquier otro documento del vehículo. */
  documentTypeId: string
  /** «Vence el» (`YYYY-MM-DD`), opcional, como en cualquier subida (paso 4). */
  expiresOn?: string
}

export interface NoteFilesOutcome {
  /**
   * La nota a la que se adjuntó. `null` = la nota NO se guardó (y no se subió nada):
   * `error` dice por qué. Con un `noteId`, la nota quedó guardada pase lo que pase con
   * los archivos.
   */
  noteId: string | null
  /** Cuántos archivos quedaron adjuntos. */
  attached: number
  /** Qué mostrar; `null` = todo salió bien. */
  error: string | null
}

/**
 * Sube los archivos con `uploadVehicleDocument` (el mismo camino que cualquier
 * documento del vehículo: mismo bucket, mismo prefijo, mismo tipo, y nacen «por
 * revisar») y los vincula a la nota en UNA llamada. Los archivos se suben de a uno:
 * uno que falla no frena a los demás ni deshace los que ya subieron.
 *
 * Si un archivo subió pero no se pudo vincular, queda como documento normal del
 * vehículo (no se borra: sería destruir evidencia por un error de vínculo) y el error
 * lo dice.
 */
export async function attachFilesToNote({
  vehicleId,
  noteId,
  files,
  noteJustSaved = false,
}: {
  vehicleId: string
  noteId: string
  files: readonly NoteFileInput[]
  noteJustSaved?: boolean
}): Promise<NoteFilesOutcome> {
  const failures: FileFailure[] = []
  const documentIds: string[] = []
  for (const { file, documentTypeId, expiresOn } of files) {
    const res = await uploadVehicleDocument({
      vehicleId,
      documentTypeId,
      file,
      ...(expiresOn ? { expiresOn } : {}),
    })
    if (res.error != null || res.documentId == null) {
      failures.push({
        filename: file.name,
        error: res.error ?? 'No se pudo registrar el documento.',
      })
    } else {
      documentIds.push(res.documentId)
    }
  }

  let linkError: string | null = null
  if (documentIds.length > 0) {
    const linked = await attachVehicleNoteDocuments({ noteId, documentIds })
    if (linked.error != null) {
      linkError = linked.error
    }
  }

  const attached = linkError == null ? documentIds.length : 0
  return {
    noteId,
    attached,
    error: describeNoteFilesOutcome({
      noteJustSaved,
      attached,
      uploadFailures: failures,
      linkError,
      orphaned: linkError == null ? 0 : documentIds.length,
    }),
  }
}

/**
 * Guarda una nota suelta y, si trae archivos, los adjunta.
 *
 * El orden importa: (1) sin `logistics.document.write` no se guarda NADA si hay
 * archivos —se avisa antes, para no dejar a medias una nota cuyo adjunto no se podría
 * hacer—; (2) la nota se guarda primero; (3) después los archivos. Lo que falle desde
 * el paso (3) deja la nota guardada y el error lo dice (`describeNoteFilesOutcome`).
 */
export async function saveNoteWithFiles({
  vehicleId,
  body,
  files,
}: {
  vehicleId: string
  body: string
  files: readonly NoteFileInput[]
}): Promise<NoteFilesOutcome> {
  if (files.length > 0 && !(await canAttachVehicleNoteDocuments())) {
    return {
      noteId: null,
      attached: 0,
      error:
        'No tenés permiso para adjuntar documentos. La nota no se guardó: sacá los archivos para guardarla sola.',
    }
  }

  const saved = await addVehicleNote({ vehicleId, body })
  if (saved.error != null || saved.noteId == null) {
    return {
      noteId: null,
      attached: 0,
      error: saved.error ?? 'No se pudo guardar la nota.',
    }
  }
  if (files.length === 0) {
    return { noteId: saved.noteId, attached: 0, error: null }
  }
  return attachFilesToNote({
    vehicleId,
    noteId: saved.noteId,
    files,
    noteJustSaved: true,
  })
}
