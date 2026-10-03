'use client'

import { useState } from 'react'
import { MAX_DESCRIPTION } from '../../quote/lib/quote-lines'

/**
 * La celda de la descripción: un campo de texto siempre a la vista (en una hoja de
 * carga rápida, abrir y cerrar cada celda sería un clic de más). Lo tecleado es un
 * borrador que se confirma al salir de la celda —con Tab, Enter o un clic afuera— y
 * **Esc lo descarta**. Una descripción vacía no se confirma: se conserva la anterior,
 * porque una línea sin nombre no se puede guardar.
 */
export function QuoteTextCell({
  ariaLabel,
  nav,
  value,
  onCommit,
}: {
  ariaLabel: string
  nav: { row: number; col: number }
  value: string
  onCommit: (text: string) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)

  function commit() {
    if (draft !== null) {
      const text = draft.trim()
      if (text !== '' && text !== value) {
        onCommit(text)
      }
      setDraft(null)
    }
  }

  return (
    <div data-cell data-row={nav.row} data-col={nav.col}>
      <input
        type="text"
        aria-label={ariaLabel}
        value={draft ?? value}
        maxLength={MAX_DESCRIPTION}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setDraft(null)
          }
        }}
        className="h-8 w-full rounded-md border border-(--color-line) bg-(--color-surface) px-2 text-[12.5px] text-(--color-ink) outline-none hover:border-(--color-copper) focus-visible:border-(--color-copper) focus-visible:ring-1 focus-visible:ring-(--color-copper)"
      />
    </div>
  )
}
