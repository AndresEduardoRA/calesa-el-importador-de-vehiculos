'use client'

import { Maximize2 } from 'lucide-react'
import { useUrlState } from '@/hooks/use-url-state'
import { PANEL_PARAM } from './panel-param'

/**
 * Abre el detalle de una sección. Va en el header de la sección y no envuelve al
 * bloque entero a propósito: las tarjetas y las tablas ya están llenas de links
 * y CTAs propios, y un contenedor clickeable encima los volvería ambiguos
 * (además de anidar interactivos, que no es HTML válido).
 */
export function SectionDrawerButton({
  id,
  label,
}: {
  id: string
  label: string
}) {
  const [, setOpen] = useUrlState(PANEL_PARAM, { history: 'push' })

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
