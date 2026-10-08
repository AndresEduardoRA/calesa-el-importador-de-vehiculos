import { FileText } from 'lucide-react'
import {
  DOCUMENT_STATUS_BADGE,
  documentStatusLabel,
} from '../../lib/vehicle-note-view'
import type { TimelineDocument } from '../../lib/vehicle-timeline'

/**
 * Los documentos que lleva una nota: nombre (con enlace al archivo si hay URL firmada), tipo
 * y estado. La URL sale de los documentos que la página ya firmó para el cajón *Documentos*
 * (`documentUrls`, por id): este componente no firma nada. Sin URL (el archivo no está o la
 * firma falló) el nombre queda como texto. Un documento sale de la lista si se borra desde
 * *Documentos*; la nota no lo "quita".
 */
export function NoteDocuments({
  documents,
  documentUrls,
}: {
  documents: readonly TimelineDocument[]
  documentUrls: Readonly<Record<string, string | null>>
}) {
  if (documents.length === 0) {
    return null
  }
  return (
    <ul
      aria-label="Archivos de la nota"
      className="m-0 mt-2 list-none space-y-1.5 p-0"
    >
      {documents.map((d) => {
        const url = documentUrls[d.id] ?? null
        const name = d.filename ?? 'Archivo'
        return (
          <li
            key={d.id}
            className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-(--color-line) px-2 py-1.5 text-[12.5px]"
          >
            <FileText
              size={13}
              aria-hidden
              className="shrink-0 text-(--color-copper)"
            />
            {url ? (
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="min-w-0 break-all text-(--color-copper-ink) hover:underline"
              >
                {name}
                <span className="sr-only"> (se abre en otra pestaña)</span>
              </a>
            ) : (
              <span className="min-w-0 break-all">{name}</span>
            )}
            {d.documentTypeName && (
              <span className="text-(--color-ink-soft)">
                {d.documentTypeName}
              </span>
            )}
            <span className={`badge ${DOCUMENT_STATUS_BADGE[d.status] ?? ''}`}>
              {documentStatusLabel(d.status)}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
