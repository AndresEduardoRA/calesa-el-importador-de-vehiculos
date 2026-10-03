'use client'

import { Paperclip } from 'lucide-react'
import type { ItemDocumentSummary } from '../../../lib/item-documents'

/**
 * El indicador de documentos de un repuesto en la hoja: un clip con **cuántos
 * requisitos de la próxima fase ya se cumplen** («1/2»), en verde si están todos,
 * en cobre si falta alguno, y sin número si la próxima fase no pide archivos (con
 * la cuenta de archivos, si los hay). Abre el drawer, donde se sube. Presentacional.
 */
export function DocumentIndicator({
  summary,
  itemName,
  onOpen,
}: {
  summary: ItemDocumentSummary
  itemName: string
  onOpen: () => void
}) {
  const required = summary.required > 0
  const text = required
    ? `${summary.met}/${summary.required}`
    : summary.total > 0
      ? String(summary.total)
      : ''
  const tone =
    summary.tone === 'ok'
      ? 'text-(--color-pine-ink)'
      : summary.tone === 'missing'
        ? 'text-(--color-copper-ink)'
        : 'text-(--color-ink-faint)'
  const label = required
    ? `Documentos de ${itemName}: ${summary.met} de ${summary.required} requisitos de la próxima fase cumplidos`
    : summary.total > 0
      ? `Documentos de ${itemName}: ${summary.total} archivos`
      : `Documentos de ${itemName}: ninguno`
  return (
    <button
      type="button"
      data-doc-indicator
      data-doc-tone={summary.tone}
      aria-label={label}
      title={label}
      onClick={onOpen}
      className={`flex h-8 w-7 flex-col items-center justify-center rounded-md outline-none hover:bg-(--color-paper-soft) focus-visible:ring-2 focus-visible:ring-(--color-copper) ${tone}`}
    >
      <Paperclip size={13} aria-hidden />
      {text && (
        <span className="tabular text-[9.5px] leading-none font-medium">
          {text}
        </span>
      )}
    </button>
  )
}
