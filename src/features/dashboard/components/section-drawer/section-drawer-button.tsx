'use client'

import { ArrowUpRight, Maximize2 } from 'lucide-react'
import { useUrlState } from '@/hooks/use-url-state'
import { PANEL_PARAM } from './panel-param'

/**
 * Abre el detalle de una sección. Va en el header de la sección y no envuelve al
 * bloque entero a propósito: las tarjetas y las tablas ya están llenas de links
 * y CTAs propios, y un contenedor clickeable encima los volvería ambiguos
 * (además de anidar interactivos, que no es HTML válido).
 *
 * `variant="hero"` es el mismo mecanismo con la pinta de CTA principal del
 * titular del panel (`PanelHero`) — para secciones sin página propia (los
 * bloques de plata del dueño), donde el CTA del titular solo puede abrir el
 * drawer, no navegar a un listado que no existe.
 */
export function SectionDrawerButton({
  id,
  label,
  variant = 'ghost',
}: {
  id: string
  label: string
  variant?: 'ghost' | 'hero'
}) {
  const [, setOpen] = useUrlState(PANEL_PARAM, { history: 'push' })

  if (variant === 'hero') {
    return (
      <button
        type="button"
        onClick={() => setOpen(id)}
        className="btn btn-copper shrink-0 gap-2 rounded-full"
      >
        {label} <ArrowUpRight size={15} />
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={() => setOpen(id)}
      aria-label={label}
      className="btn btn-ghost btn-sm shrink-0 gap-1 text-xs"
    >
      <Maximize2 size={13} /> Ver detalle
    </button>
  )
}
