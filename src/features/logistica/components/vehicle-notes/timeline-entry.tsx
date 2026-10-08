'use client'

import { ArrowRight, Lock, StickyNote } from 'lucide-react'
import { fmtDateTime } from '@/lib/dates'
import type { TimelineEntry } from '../../lib/vehicle-timeline'
import { NoteContent } from './note-content'
import type { NoteDocumentTypeOption } from './note-file-picker'

/**
 * Una fila de la línea de tiempo del vehículo.
 *  - **Cambio de fase**: «De → A», fecha y hora, quién, y debajo su nota. La nota con fila en
 *    `vehicle_notes` (editable) se ve y se edita como cualquier otra; la que sólo está en el
 *    historial —anteriores al bloc y la automática de la subasta— es de sólo lectura y lo dice.
 *  - **Nota suelta**: autor, fecha y hora, y la fase en la que estaba el vehículo.
 */
export function TimelineEntryItem({
  vehicleId,
  entry,
  documentUrls,
  documentTypes,
  canAttach,
  editingId,
  onEdit,
  onCloseEdit,
  onDelete,
}: {
  vehicleId: string
  entry: TimelineEntry
  documentUrls: Readonly<Record<string, string | null>>
  documentTypes: readonly NoteDocumentTypeOption[]
  canAttach: boolean
  editingId: string | null
  onEdit: (noteId: string) => void
  onCloseEdit: () => void
  onDelete: (noteId: string, isPhaseNote: boolean) => void
}) {
  // La nota de un cambio de fase que tiene fila en `vehicle_notes` (la editable).
  const phaseNote =
    entry.kind === 'move' && entry.note?.kind === 'editable'
      ? entry.note.note
      : null

  return (
    <li data-timeline-kind={entry.kind} className="flex gap-2.5">
      <span
        aria-hidden
        className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-(--color-paper-soft) text-(--color-ink-soft)"
      >
        {entry.kind === 'move' ? (
          <ArrowRight size={12} />
        ) : (
          <StickyNote size={12} />
        )}
      </span>

      <div className="min-w-0 flex-1 text-[13px]">
        {entry.kind === 'move' ? (
          <>
            <div className="flex flex-wrap items-baseline gap-x-2 text-(--color-ink)">
              <span className="font-medium">
                {entry.fromName
                  ? `${entry.fromName} → ${entry.toName}`
                  : `Entró a ${entry.toName}`}
              </span>
              <span className="tabular text-[11.5px] text-(--color-ink-faint)">
                {fmtDateTime(entry.at)}
              </span>
              {entry.authorName && (
                <span className="text-[11.5px] text-(--color-ink-soft)">
                  {entry.authorName}
                </span>
              )}
            </div>
            {phaseNote && (
              <NoteContent
                vehicleId={vehicleId}
                note={phaseNote}
                documentUrls={documentUrls}
                documentTypes={documentTypes}
                canAttach={canAttach}
                editing={editingId === phaseNote.id}
                onEdit={() => onEdit(phaseNote.id)}
                onCloseEdit={onCloseEdit}
                onDelete={() => onDelete(phaseNote.id, true)}
              />
            )}
            {entry.note?.kind === 'readonly' && (
              <>
                <p className="m-0 mt-0.5 whitespace-pre-wrap break-words text-(--color-ink-soft)">
                  {entry.note.body}
                </p>
                <p className="m-0 mt-0.5 flex items-center gap-1 text-[11.5px] text-(--color-ink-faint)">
                  <Lock size={10} aria-hidden /> Nota del historial: no se edita
                </p>
              </>
            )}
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-baseline gap-x-2 text-(--color-ink)">
              <span className="font-medium">Nota</span>
              <span className="tabular text-[11.5px] text-(--color-ink-faint)">
                {fmtDateTime(entry.at)}
              </span>
              {entry.authorName && (
                <span className="text-[11.5px] text-(--color-ink-soft)">
                  {entry.authorName}
                </span>
              )}
            </div>
            <p className="m-0 text-[11.5px] text-(--color-ink-faint)">
              {entry.phaseName
                ? `En la fase «${entry.phaseName}»`
                : 'Antes de entrar al flujo'}
            </p>
            <NoteContent
              vehicleId={vehicleId}
              note={entry}
              documentUrls={documentUrls}
              documentTypes={documentTypes}
              canAttach={canAttach}
              editing={editingId === entry.id}
              onEdit={() => onEdit(entry.id)}
              onCloseEdit={onCloseEdit}
              onDelete={() => onDelete(entry.id, false)}
            />
          </>
        )}
      </div>
    </li>
  )
}
