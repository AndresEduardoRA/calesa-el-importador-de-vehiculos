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

/** Los tipos que vencen (`expiry_mode`) de una lista: sus archivos no se guardan sin «Vence el». */
export function expiringTypeIds(
  documentTypes: readonly { id: string; expiry_mode?: string | null }[],
): ReadonlySet<string> {
  return new Set(
    documentTypes
      .filter((t) => (t.expiry_mode ?? null) != null)
      .map((t) => t.id),
  )
}

/**
 * Paso 5 de chapería, llegadas y vencimientos: los archivos de un tipo que VENCE sin «Vence el», por
 * nombre. Vacío = se puede guardar. `expiringTypeIds` son los tipos con `expiry_mode`.
 */
export function filesMissingExpiry(
  files: readonly PendingNoteFile[],
  expiringTypeIds: ReadonlySet<string>,
): string[] {
  return files
    .filter((f) => expiringTypeIds.has(f.documentTypeId) && !f.expiresOn)
    .map((f) => f.file.name)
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
