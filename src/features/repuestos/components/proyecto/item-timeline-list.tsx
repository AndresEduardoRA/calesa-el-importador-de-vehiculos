'use client'

import { ArrowRight, CirclePlus, StickyNote, Trash2 } from 'lucide-react'
import { fmtDate } from '@/lib/dates'
import { isStockEvent, type TimelineEntry } from '../../lib/item-timeline'

/**
 * La línea de tiempo de un repuesto (§6.3): **una sola**, con los cambios de fase
 * (con su nota), las notas sueltas y el alta, por fecha y lo más nuevo arriba. Un
 * movimiento de stock (B8: «Pasó a stock», «Salió del stock») es una fila de
 * historial **sin cambio de fase** y se dice así. El
 * orden ya viene resuelto (`buildTimeline`). Una nota la puede borrar quien la
 * escribió (la base lo vuelve a exigir).
 */
export function ItemTimelineList({
  entries,
  currentUserId,
  canEdit,
  onDeleteNote,
}: {
  entries: readonly TimelineEntry[]
  currentUserId: string
  canEdit: boolean
  onDeleteNote: (noteId: string) => void
}) {
  return (
    <ol aria-label="Línea de tiempo" className="m-0 list-none space-y-3 p-0">
      {entries.map((entry) => (
        <li
          key={`${entry.kind}-${entry.id}`}
          data-timeline-kind={entry.kind}
          className="flex gap-2.5"
        >
          <span
            aria-hidden
            className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-(--color-paper-soft) text-(--color-ink-soft)"
          >
            {entry.kind === 'move' ? (
              <ArrowRight size={12} />
            ) : entry.kind === 'note' ? (
              <StickyNote size={12} />
            ) : (
              <CirclePlus size={12} />
            )}
          </span>

          <div className="min-w-0 flex-1 text-[13px]">
            <div className="flex flex-wrap items-baseline gap-x-2 text-(--color-ink)">
              <span className="tabular text-[11.5px] text-(--color-ink-faint)">
                {fmtDate(entry.date)}
              </span>
              {entry.kind === 'move' && (
                <span className="font-medium">
                  {isStockEvent(entry)
                    ? `En ${entry.toName} · sin cambio de fase`
                    : `${entry.fromName ? `${entry.fromName} → ` : 'Entró a '}${entry.toName}`}
                </span>
              )}
              {entry.kind === 'created' && (
                <span className="font-medium">Repuesto cargado</span>
              )}
              {entry.authorName && (
                <span className="text-[11.5px] text-(--color-ink-soft)">
                  {entry.authorName}
                </span>
              )}
            </div>

            {entry.kind === 'move' && entry.note && (
              <p className="m-0 mt-0.5 whitespace-pre-wrap text-(--color-ink-soft)">
                {entry.note}
              </p>
            )}
            {entry.kind === 'note' && (
              <div className="mt-0.5 flex items-start gap-2">
                <p className="m-0 min-w-0 flex-1 whitespace-pre-wrap text-(--color-ink)">
                  {entry.body}
                </p>
                {canEdit && entry.authorId === currentUserId && (
                  <button
                    type="button"
                    onClick={() => onDeleteNote(entry.id)}
                    aria-label="Borrar la nota"
                    title="Borrar la nota"
                    className="shrink-0 rounded p-1 text-(--color-ink-faint) hover:bg-(--color-rust)/10 hover:text-(--color-rust-ink)"
                  >
                    <Trash2 size={13} aria-hidden />
                  </button>
                )}
              </div>
            )}
          </div>
        </li>
      ))}
    </ol>
  )
}
