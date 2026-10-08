'use client'

import { useId, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { CharCounter } from '@/components/ui/char-counter'
import { toastError } from '@/lib/toast-error'
import { updateVehicleNote } from '../../actions/vehicle-note-actions'
import { attachFilesToNote } from '../../queries/vehicle-note-files.client'
import {
  expiringTypeIds,
  filesHaveTypes,
  filesMissingExpiry,
  noteBodyProblem,
  toNoteFileInputs,
  type PendingNoteFile,
} from '../../lib/vehicle-note-view'
import {
  VEHICLE_NOTE_MAX_BODY,
  type TimelineNoteData,
} from '../../lib/vehicle-timeline'
import { NoteFilePicker, type NoteDocumentTypeOption } from './note-file-picker'

/**
 * Editar una nota propia en el lugar: el texto (mismo tope que al crearla) y, además, sumarle
 * archivos. **Quitar un archivo de una nota queda fuera**: el documento sigue siendo del
 * vehículo y se maneja desde *Documentos*.
 *
 * Orden: primero el texto (si cambió), después los archivos. Si el texto no se guarda no se
 * sube nada. Si los archivos fallan, el texto YA quedó guardado y el error lo dice. Un
 * rechazo de la action —la nota que otra pestaña borró, una que no es tuya— se muestra
 * acá y la lista se vuelve a leer, sin romper la pantalla.
 */
export function NoteEditForm({
  vehicleId,
  note,
  documentTypes,
  canAttach,
  onClose,
}: {
  vehicleId: string
  note: TimelineNoteData
  documentTypes: readonly NoteDocumentTypeOption[]
  canAttach: boolean
  onClose: () => void
}) {
  const router = useRouter()
  const bodyId = useId()
  const counterId = `${bodyId}-count`
  const errorId = `${bodyId}-error`
  const [body, setBody] = useState(note.body)
  const [files, setFiles] = useState<PendingNoteFile[]>([])
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const showFiles = canAttach && documentTypes.length > 0

  async function save() {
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

    const bodyChanged = body.trim() !== note.body
    if (bodyChanged) {
      const res = await updateVehicleNote({ noteId: note.id, body })
      if (res.error != null) {
        setPending(false)
        setError(res.error)
        toastError(res.error)
        // La nota puede haber desaparecido (otra pestaña la borró): se vuelve a leer.
        router.refresh()
        return
      }
    }
    if (files.length > 0) {
      const out = await attachFilesToNote({
        vehicleId,
        noteId: note.id,
        files: toNoteFileInputs(files),
      })
      if (out.error != null) {
        setPending(false)
        setFiles([])
        setError(bodyChanged ? `El texto se guardó. ${out.error}` : out.error)
        router.refresh()
        return
      }
    }
    setPending(false)
    if (bodyChanged || files.length > 0) {
      toast.success('Nota guardada')
      router.refresh()
    }
    onClose()
  }

  return (
    <form
      aria-label="Editar la nota"
      className="mt-1 space-y-2"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <label htmlFor={bodyId} className="sr-only">
        Texto de la nota
      </label>
      <textarea
        id={bodyId}
        value={body}
        rows={3}
        maxLength={VEHICLE_NOTE_MAX_BODY}
        autoFocus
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

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={onClose}
          disabled={pending}
          className="btn btn-ghost min-h-10 sm:min-h-0"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={pending}
          className="btn btn-copper min-h-10 sm:min-h-0"
        >
          {pending ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </form>
  )
}
