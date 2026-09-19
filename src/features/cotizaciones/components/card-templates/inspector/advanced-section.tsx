'use client'

import { useState } from 'react'
import { Row } from './content-section'

/** "Avanzado" (§4.c, mockup `:325-373`): hechos derivados que no son ni
 *  contenido ni color — qué columnas ocupa una celda, qué rol tiene,
 *  cuántas otras lo comparten. Colapsado por defecto, con el mismo chevron
 *  que el mockup (`advOpen`/`advChevron`, `:328`, `:882`) — no agrega
 *  ningún control nuevo, sólo el disclosure que lo envuelve. */
export function AdvancedSection({
  facts,
}: {
  facts: { label: string; value: string }[]
}) {
  const [open, setOpen] = useState(false)
  if (facts.length === 0) {
    return null
  }
  return (
    <div className="space-y-1.5 border-t border-(--color-line) pt-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex min-h-11 w-full items-center justify-between text-[10px] font-semibold tracking-wide text-(--color-ink-faint) uppercase hover:text-(--color-ink-soft) lg:min-h-0"
      >
        <span>Avanzado</span>
        <span aria-hidden>{open ? '⌄' : '›'}</span>
      </button>
      {open && (
        <div className="space-y-1.5">
          {facts.map((f) => (
            <Row key={f.label} label={f.label} value={f.value} mono />
          ))}
        </div>
      )}
    </div>
  )
}
