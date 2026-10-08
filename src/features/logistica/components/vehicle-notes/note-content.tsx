'use client'

import { Pencil, Trash2 } from 'lucide-react'
import { fmtDateTime } from '@/lib/dates'
import type { TimelineNoteData } from '../../lib/vehicle-timeline'
import { NoteDocuments } from './note-documents'
import { NoteEditForm } from './note-edit-form'
import type { NoteDocumentTypeOption } from './note-file-picker'

/**
 * El cuerpo de una nota con fila en `vehicle_notes` —suelta o la de un cambio de fase—: el
 * texto, «editada», sus documentos y, SÓLO si es de quien mira (`note.mine`), Editar y Borrar.
 * Si se está editando, el formulario ocupa el lugar del texto. Los botones son una ayuda de la
 * pantalla; que sólo el autor pueda tocarla lo exige la base.
 */
export function NoteContent({
  vehicleId,
  note,
  documentUrls,
  documentTypes,
  canAttach,
  editing,
  onEdit,
  onCloseEdit,
  onDelete,
}: {
  vehicleId: string
  note: TimelineNoteData
  documentUrls: Readonly<Record<string, string | null>>
  documentTypes: readonly NoteDocumentTypeOption[]
  canAttach: boolean
  editing: boolean
  onEdit: () => void
  onCloseEdit: () => void
  onDelete: () => void
}) {
  if (editing && note.mine) {
    return (
      <>
        <NoteEditForm
          vehicleId={vehicleId}
          note={note}
          documentTypes={documentTypes}
          canAttach={canAttach}
          onClose={onCloseEdit}
        />
        <NoteDocuments documents={note.documents} documentUrls={documentUrls} />
      </>
    )
  }
  return (
    <>
      <p className="m-0 mt-0.5 whitespace-pre-wrap break-words text-(--color-ink)">
        {note.body}
      </p>
      {note.editedAt && (
        <p className="m-0 mt-0.5 text-[11.5px] text-(--color-ink-faint)">
          editada {fmtDateTime(note.editedAt)}
        </p>
      )}
      <NoteDocuments documents={note.documents} documentUrls={documentUrls} />
      {note.mine && (
        <div className="mt-1.5 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onEdit}
            className="btn btn-ghost btn-sm min-h-9 sm:min-h-0"
          >
            <Pencil size={12} aria-hidden /> Editar
            <span className="sr-only"> la nota</span>
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="btn btn-ghost btn-sm min-h-9 text-(--color-rust-ink) sm:min-h-0"
          >
            <Trash2 size={12} aria-hidden /> Borrar
            <span className="sr-only"> la nota</span>
          </button>
        </div>
      )}
    </>
  )
}
