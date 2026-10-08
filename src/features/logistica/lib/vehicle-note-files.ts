/**
 * Qué se le dice a quien guardó una nota con archivos (S1). Puro y sin React.
 *
 * Guardar una nota con archivos son tres pasos que pueden fallar por separado:
 * guardar la nota (server action), subir cada archivo (navegador → Storage +
 * `vehicle_documents`) y vincular los subidos a la nota (server action). La regla
 * es que **la nota queda** si lo que falla viene después de guardarla, y que el
 * error lo dice, con el nombre del archivo y el motivo: nunca un «error» a secas
 * sobre una nota que sí se guardó.
 */

export interface FileFailure {
  filename: string
  error: string
}

export interface NoteFilesReport {
  /** `true` = la nota se acaba de guardar en este mismo paso; `false` = ya existía. */
  noteJustSaved: boolean
  /** Cuántos archivos quedaron adjuntos a la nota. */
  attached: number
  /** Los que no se pudieron subir. */
  uploadFailures: readonly FileFailure[]
  /** Por qué no se pudieron vincular los que sí se subieron; `null` = se vincularon. */
  linkError: string | null
  /** Cuántos se subieron pero no se vincularon (están en los documentos del vehículo). */
  orphaned: number
}

/** Sin el punto final: el mensaje se arma como una sola oración. */
function bare(text: string): string {
  return text.replace(/[.\s]+$/, '')
}

function names(failures: readonly FileFailure[]): string {
  return failures.map((f) => `«${f.filename}» (${bare(f.error)})`).join('; ')
}

/** El texto del error para mostrar, o `null` si todo salió bien. */
export function describeNoteFilesOutcome(
  report: NoteFilesReport,
): string | null {
  const parts: string[] = []
  if (report.uploadFailures.length > 0) {
    parts.push(
      `no se pudo subir ${names(report.uploadFailures)}${
        report.attached > 0 ? '. Los demás archivos sí quedaron adjuntos' : ''
      }`,
    )
  }
  if (report.linkError != null) {
    const subject =
      report.orphaned === 1
        ? 'un archivo se subió'
        : `${report.orphaned} archivos se subieron`
    parts.push(
      `${subject} a los documentos del vehículo pero no se pudo adjuntar a la nota: ${bare(report.linkError)}`,
    )
  }
  if (parts.length === 0) {
    return null
  }
  const text = parts.join('. Además, ')
  return report.noteJustSaved
    ? `La nota se guardó, pero ${text}.`
    : `${text.charAt(0).toUpperCase()}${text.slice(1)}.`
}
