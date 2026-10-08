/**
 * Lo puro del bloc de notas del vehículo (S2): la validación del texto, las etiquetas de
 * estado de un documento y el modelo de los archivos elegidos antes de guardar. Sin React.
 */

import { VEHICLE_NOTE_MAX_BODY } from './vehicle-timeline'

/**
 * Por qué un texto no sirve como nota, o `null` si sirve. Es la misma regla que el CHECK de
 * la tabla y que la action (`vehicle-note-actions`): algo que no sea espacio en blanco
 * —espacios, tabs y saltos de línea— y a lo sumo `VEHICLE_NOTE_MAX_BODY` caracteres recortado.
 */
export function noteBodyProblem(raw: string): string | null {
  const body = raw.trim()
  if (body === '') {
    return 'Escribí la nota.'
  }
  if (body.length > VEHICLE_NOTE_MAX_BODY) {
    return `La nota admite hasta ${VEHICLE_NOTE_MAX_BODY} caracteres.`
  }
  return null
}

/** Estado de un `vehicle_documents`, como se dice en el cajón Documentos. */
export const DOCUMENT_STATUS_LABEL: Record<string, string> = {
  pending: 'Pendiente',
  uploaded: 'Por revisar',
  approved: 'Aprobado',
  rejected: 'Rechazado',
}

/** Misma convención de color que el historial de documentos: sin color por defecto. */
export const DOCUMENT_STATUS_BADGE: Record<string, string> = {
  uploaded: 'badge-copper',
  approved: 'badge-pine',
  rejected: 'badge-rust',
}

export function documentStatusLabel(status: string): string {
  return DOCUMENT_STATUS_LABEL[status] ?? status
}

/** Los formatos que acepta el bucket (los mismos del selector del cajón Documentos). */
export const NOTE_FILE_ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,.heic,.heif'

/** Un archivo elegido para una nota, todavía sin subir. El tipo se elige archivo por archivo. */
export interface PendingNoteFile {
  key: string
  file: File
  /** `''` = todavía sin elegir. */
  documentTypeId: string
  /** «Vence el» (`YYYY-MM-DD`), opcional (paso 4 de chapería, llegadas y vencimientos). Sin
   *  cargar = sin fecha. */
  expiresOn?: string | null
}

/** ¿Se puede guardar? Todos los archivos tienen su tipo. */
export function filesHaveTypes(files: readonly PendingNoteFile[]): boolean {
  return files.every((f) => f.documentTypeId !== '')
}

/** Lo que recibe `saveNoteWithFiles` / `attachFilesToNote`. */
export function toNoteFileInputs(files: readonly PendingNoteFile[]) {
  return files.map(({ file, documentTypeId, expiresOn }) => ({
    file,
    documentTypeId,
    // Sólo si se cargó: sin fecha, el documento sube como siempre.
    ...(expiresOn ? { expiresOn } : {}),
  }))
}
