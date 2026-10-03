'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { MAX_DESCRIPTION } from '../../quote/lib/quote-lines'

/**
 * La fila que cierra cada bloque, como la fila vacía del final de la planilla: se escribe
 * el nombre del repuesto y **Enter o Tab** crean la línea y llevan el foco a su costo
 * (`onAdd` mueve el foco). Una línea sin nombre no se crea: Tab sin escribir nada pasa de
 * largo. Esc borra lo escrito.
 */
export function QuoteAddRow({
  block,
  columnCount,
  onAdd,
}: {
  block: 'import' | 'local'
  /** Columnas de la tabla (para el `colSpan`). */
  columnCount: number
  /** Crea la línea y mueve el foco a su costo. */
  onAdd: (description: string) => void
}) {
  const [text, setText] = useState('')

  function submit(): boolean {
    const description = text.trim()
    if (description === '') {
      return false
    }
    setText('')
    onAdd(description)
    return true
  }

  return (
    <tr className="bg-(--color-paper-soft)" data-quote-add-row={block}>
      <td colSpan={columnCount} className="px-2.5 py-2">
        <div className="sticky left-0 w-[min(calc(100vw-4rem),32rem)]">
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
          >
            <Plus
              size={14}
              aria-hidden
              className="shrink-0 text-(--color-ink-faint)"
            />
            <input
              data-add-input
              type="text"
              value={text}
              maxLength={MAX_DESCRIPTION}
              aria-label={`Agregar un repuesto ${block === 'import' ? 'importado' : 'local'}`}
              placeholder="Agregar un repuesto: escribí el nombre y Enter o Tab"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setText('')
                  return
                }
                if (
                  (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) &&
                  !e.ctrlKey &&
                  !e.metaKey &&
                  !e.altKey
                ) {
                  if (submit()) {
                    e.preventDefault()
                  }
                }
              }}
              className="h-8 min-w-48 flex-1 rounded-md border border-(--color-line) bg-(--color-surface) px-2 text-[12.5px] outline-none focus-visible:border-(--color-copper) focus-visible:ring-1 focus-visible:ring-(--color-copper)"
            />
          </form>
        </div>
      </td>
    </tr>
  )
}
