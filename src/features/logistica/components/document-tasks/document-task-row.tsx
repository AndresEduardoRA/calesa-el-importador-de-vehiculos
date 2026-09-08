import Link from 'next/link'
import { FileText } from 'lucide-react'
import type {
  DocumentTaskRowView,
  DocumentTaskTone,
} from '../../lib/document-task-buckets'

/** Colores de la columna «nota», mismo criterio que `InboxRow.FALTA_CLASS`:
 *  tokens `-ink` (o `--viz-status-warn`, que ya conmuta) porque acá el hue
 *  pinta TEXTO — el hue base solo manda en el punto de la fase. */
const NOTA_CLASS: Record<DocumentTaskTone, string> = {
  rust: 'text-(--color-rust-ink)',
  copper: 'text-(--color-ink-soft)',
  warn: 'text-(--viz-status-warn)',
}

const ICON_CLASS: Record<DocumentTaskTone, string> = {
  rust: 'text-(--color-rust-ink)',
  copper: 'text-(--color-copper-ink)',
  warn: 'text-(--viz-status-warn)',
}

/**
 * Una fila de Archivos por tareas: `tipo de documento · vehículo/lote · fase +
 * nota · botón`, en la grilla de cuatro columnas del prototipo — la misma
 * estructura en los tres grupos, con el significado de «nota» y el botón
 * cambiando por grupo (ver `document-task-buckets.ts`).
 *
 * El botón se OCULTA, no se deshabilita, cuando `!canWriteDocuments`: mismo
 * patrón que `document-checklist-row.tsx` y `phase-now-card.tsx` — se ve la
 * tarea, no la acción que fallaría contra RLS.
 */
export function DocumentTaskRow({
  row,
  tone,
  canWriteDocuments,
}: {
  row: DocumentTaskRowView
  tone: DocumentTaskTone
  canWriteDocuments: boolean
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1.05fr)_minmax(0,1.25fr)_130px] items-center gap-4 border-b border-(--color-surface-3) px-4.5 py-3.5 last:border-b-0">
      <div className="flex min-w-0 items-center gap-2.5">
        <FileText
          size={15}
          className={`shrink-0 ${ICON_CLASS[tone]}`}
          aria-hidden
        />
        <span className="truncate text-[13.5px] font-medium text-(--color-ink)">
          {row.documentTypeName}
        </span>
      </div>

      <div className="min-w-0">
        <div className="truncate text-[13px] font-medium text-(--color-ink)">
          {row.title}
        </div>
        <div className="tabular truncate text-[11.5px] text-(--color-ink-faint)">
          {row.ref}
        </div>
      </div>

      <div className="flex min-w-0 items-center gap-2">
        <span
          aria-hidden
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ background: row.phaseColor ?? 'var(--color-ink-faint)' }}
        />
        <span
          className={`min-w-0 truncate text-[12.5px] font-medium ${NOTA_CLASS[tone]}`}
          title={row.nota}
        >
          {row.nota}
        </span>
      </div>

      <div className="flex justify-end">
        {canWriteDocuments ? (
          <Link
            href={row.actionHref}
            className={
              row.actionVariant === 'primario'
                ? 'inline-flex h-8 max-w-full items-center rounded-lg bg-(--color-copper) px-3 text-[12.5px] font-semibold text-white transition-colors hover:bg-(--color-copper-dark)'
                : 'inline-flex h-8 max-w-full items-center rounded-lg border border-(--color-line) bg-(--color-surface-2) px-3 text-[12.5px] font-semibold text-(--color-ink-soft) transition-colors hover:bg-(--color-paper-soft)'
            }
          >
            <span className="truncate">{row.actionLabel}</span>
          </Link>
        ) : null}
      </div>
    </div>
  )
}
