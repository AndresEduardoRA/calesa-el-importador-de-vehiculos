'use client'

import { useId, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { CharCounter } from '@/components/ui/char-counter'
import { saveNoteWithFiles } from '../../queries/vehicle-note-files.client'
import {
  expiringTypeIds,
  filesHaveTypes,
  filesMissingExpiry,
  noteBodyProblem,
  toNoteFileInputs,
  type PendingNoteFile,
} from '../../lib/vehicle-note-view'
import { VEHICLE_NOTE_MAX_BODY } from '../../lib/vehicle-timeline'
import { NoteFilePicker, type NoteDocumentTypeOption } from './note-file-picker'

/**
 * El formulario de nota nueva: texto (con contador y tope), archivos opcionales y «Guardar
 * nota». Se puede escribir en cualquier momento, sin cambiar de fase.
 *
 * QUÉ PASA SEGÚN COMO SALGA `saveNoteWithFiles`:
 *  - sin error → se limpia y la lista se actualiza;
 *  - **con error pero con `noteId`** → la nota SÍ se guardó (ya está en la lista): se limpia el
 *    campo —dejar el texto invitaría a guardar la misma nota dos veces— y el error de los
 *    archivos queda a la vista, con el nombre de cada uno. Los que fallaron se vuelven a
 *    adjuntar con «Editar» en la nota;
 *  - **sin `noteId`** → no se guardó nada: el texto y los archivos se conservan.
 */
export function NoteComposeForm({
  vehicleId,
  documentTypes,
  canAttach,
}: {
  vehicleId: string
  documentTypes: readonly NoteDocumentTypeOption[]
  canAttach: boolean
}) {
  const router = useRouter()
  const bodyId = useId()
  const counterId = `${bodyId}-count`
  const errorId = `${bodyId}-error`
  const [body, setBody] = useState('')
  const [files, setFiles] = useState<PendingNoteFile[]>([])
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const showFiles = canAttach && documentTypes.length > 0

  async function submit() {
    if (pending) {
      return
    }
    const problem = noteBodyProblem(body)
    if (problem) {
      setError(problem)
      return
    }
    if (!filesHaveTypes(files)) {
      setError('Elegí el tipo de cada archivo.')
      return
    }
    const withoutExpiry = filesMissingExpiry(
      files,
      expiringTypeIds(documentTypes),
    )
    if (withoutExpiry.length > 0) {
      setError(
        `Cargá «Vence el» de ${withoutExpiry.join(', ')}: su tipo de documento vence.`,
      )
      return
    }
    setPending(true)
    setError(null)
    const res = await saveNoteWithFiles({
      vehicleId,
      body,
      files: toNoteFileInputs(files),
    })
    setPending(false)

    if (res.noteId == null) {
      // No se guardó nada: se conserva todo lo escrito.
      setError(res.error ?? 'No se pudo guardar la nota.')
      return
    }
    // La nota está guardada, haya o no error con los archivos.
    setBody('')
    setFiles([])
    if (res.error != null) {
      setError(res.error)
      // La nota quedó guardada pero algún archivo no: subió sin vincularse (o
      // no subió), y ese camino no pasa por una action que revalide.
      router.refresh()
    } else {
      toast.success('Nota guardada')
    }
  }

  return (
    <form
      aria-label="Agregar una nota"
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <label htmlFor={bodyId} className="label">
        Nota nueva
      </label>
      <textarea
        id={bodyId}
        value={body}
        rows={3}
        maxLength={VEHICLE_NOTE_MAX_BODY}
        placeholder="Qué pasó, con quién hablaste, qué falta…"
        aria-describedby={error ? `${counterId} ${errorId}` : counterId}
        aria-invalid={error != null}
        onChange={(e) => {
          setBody(e.target.value)
          setError(null)
        }}
        className="textarea"
      />
      <div className="text-right">
        <CharCounter
          id={counterId}
          length={body.length}
          max={VEHICLE_NOTE_MAX_BODY}
        />
      </div>

      {showFiles && (
        <NoteFilePicker
          files={files}
          documentTypes={documentTypes}
          disabled={pending}
          onChange={setFiles}
        />
      )}

      {error && (
        <p
          id={errorId}
          role="alert"
          className="m-0 rounded-md border border-(--color-rust)/30 bg-(--color-rust-soft) px-3 py-2 text-[13px] text-(--color-rust-ink)"
        >
          {error}
        </p>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={pending}
          className="btn btn-copper min-h-10 w-full sm:min-h-0 sm:w-auto"
        >
          {pending ? 'Guardando…' : 'Guardar nota'}
        </button>
      </div>
    </form>
  )
}
