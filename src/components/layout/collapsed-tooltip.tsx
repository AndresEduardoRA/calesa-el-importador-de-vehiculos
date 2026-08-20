'use client'

import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export interface TooltipHandlers {
  onMouseEnter: (event: React.SyntheticEvent<HTMLElement>) => void
  onMouseLeave: () => void
  onFocus: (event: React.SyntheticEvent<HTMLElement>) => void
  onBlur: () => void
}

/** Tooltip vía portal a `document.body`: evita crecer el ancho del `<nav>`
 * comprimido (un tooltip `absolute` ahí adentro dispara scroll horizontal,
 * ya que un `overflow-y` distinto de `visible` fuerza `overflow-x: auto`).
 * Render-prop en vez de `cloneElement`: soporta tanto elementos nativos
 * (Link, div) como componentes propios (PerspectiveSwitcher) sin depender
 * de que reenvíen props arbitrarias. */
export function CollapsedTooltip({
  label,
  children,
}: {
  label: string
  children: (handlers: TooltipHandlers) => ReactNode
}) {
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(
    null,
  )

  function show(event: React.SyntheticEvent<HTMLElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    setCoords({ top: rect.top + rect.height / 2, left: rect.right + 8 })
  }

  function hide() {
    setCoords(null)
  }

  return (
    <>
      {children({
        onMouseEnter: show,
        onMouseLeave: hide,
        onFocus: show,
        onBlur: hide,
      })}
      {coords &&
        createPortal(
          <span
            role="tooltip"
            style={{ top: coords.top, left: coords.left }}
            className="pointer-events-none fixed z-50 -translate-y-1/2 whitespace-nowrap rounded-md bg-(--color-ink-faint) px-2 py-1 text-xs font-medium text-white shadow-md"
          >
            {label}
          </span>,
          document.body,
        )}
    </>
  )
}
