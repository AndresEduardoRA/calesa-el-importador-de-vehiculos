'use client'

import { useState } from 'react'
import { FileText, Lock, RotateCcw, type LucideIcon } from 'lucide-react'
import type {
  DocumentTaskGroupView,
  DocumentTaskTone,
} from '../../lib/document-task-buckets'
import { DocumentTaskRow } from './document-task-row'

const TONE_CHIP: Record<DocumentTaskTone, string> = {
  rust: 'bg-(--color-rust-soft) text-(--color-rust-ink)',
  copper: 'bg-(--color-copper-soft) text-(--color-copper-ink)',
  // No hay variante ámbar de `.badge` y `--color-amber` mide 2,31:1 sobre
  // superficie: mismo apaño que ya documentan `InboxGroup` y
  // `ChainGroupHeader`.
  warn: 'bg-amber-50 text-(--viz-status-warn) dark:bg-amber-500/15',
}

const TONE_ICON: Record<DocumentTaskTone, LucideIcon> = {
  rust: Lock,
  copper: FileText,
  warn: RotateCcw,
}

/**
 * Un grupo de Archivos por tareas: encabezado (icono, título, píldora de
 * conteo y la línea que explica por qué el grupo existe) y la tarjeta con sus
 * filas. Mismo layout que `InboxGroup` (G6).
 *
 * **La píldora es el total del grupo en TODO el alcance, no las filas que se
 * ven.** Sale de `logistics_document_task_summary()`, que agrega en SQL.
 *
 * **Un grupo vacío no se dibuja.** Un encabezado con `0` y nada debajo agrega
 * ruido — mismo criterio que `InboxGroup` y `ChainGroupHeader`.
 */
export function DocumentTaskGroup({
  group,
  rowsShown,
  canWriteDocuments,
}: {
  group: DocumentTaskGroupView
  rowsShown: number
  canWriteDocuments: boolean
}) {
  const [expanded, setExpanded] = useState(false)

  if (group.total === 0) {
    return null
  }

  const Icon = TONE_ICON[group.tone]
  const visible = expanded ? group.rows : group.rows.slice(0, rowsShown)
  const remaining = group.total - visible.length
  const canExpand = !expanded && group.rows.length > visible.length

  return (
    <section>
      <div className="mb-2.5 flex items-center gap-2.5">
        <span
          aria-hidden
          className={`flex h-5.5 w-5.5 shrink-0 items-center justify-center rounded-md ${TONE_CHIP[group.tone]}`}
        >
          <Icon size={12} strokeWidth={2.3} />
        </span>
        <h2 className="text-[14.5px] font-semibold text-(--color-ink)">
          {group.title}
        </h2>
        <span
          className={`tabular rounded-[10px] px-2 py-0.5 text-xs font-semibold ${TONE_CHIP[group.tone]}`}
        >
          {group.total}
        </span>
        <span className="min-w-0 flex-1 truncate text-[12.5px] text-(--color-ink-faint)">
          {group.porque}
        </span>
      </div>

      <div className="overflow-hidden rounded-[14px] border border-(--color-line) bg-(--color-surface) shadow-theme-sm">
        {visible.map((row) => (
          <DocumentTaskRow
            key={`${row.vehicleId}-${row.documentTypeName}-${row.nota}`}
            row={row}
            tone={group.tone}
            canWriteDocuments={canWriteDocuments}
          />
        ))}

        {remaining > 0 ? (
          canExpand ? (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="block w-full bg-(--color-paper-soft) px-4.5 py-2.5 text-left text-[12.5px] font-medium text-(--color-copper-ink) hover:underline"
            >
              Ver los {remaining} restantes
            </button>
          ) : (
            // El RPC acota las filas por combinación de hechos, así que un
            // grupo muy grande no trae todo. Decirlo es preferible a un «ver
            // más» que despliega menos de lo que promete.
            <p className="bg-(--color-paper-soft) px-4.5 py-2.5 text-[12.5px] font-medium text-(--color-ink-faint)">
              Quedan {remaining} más — buscá el vehículo puntual en Ver
              carpetas.
            </p>
          )
        ) : null}
      </div>
    </section>
  )
}
