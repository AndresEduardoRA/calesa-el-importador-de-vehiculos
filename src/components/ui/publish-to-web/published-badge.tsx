import { EyeOff, Globe } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { WebVisibility } from './types'

/**
 * Estado de vitrina de una fila, legible de un vistazo en el listado.
 *
 * Tres estados, no dos, porque «marcado como público» y «se ve» no son lo
 * mismo (ver `WebVisibility`). El reparto de color sigue la regla de
 * `globals.css`: verde = está pasando algo bueno, rojo = alerta, y el estado
 * de reposo —fuera de la web— va **sin** color, porque si todo lleva color el
 * color no dice nada.
 *
 * El `title` lleva el motivo entero: la card no tiene lugar para una lista y
 * el detalle completo vive en `PublishToWebPanel`.
 */
export function PublishedBadge({
  visibility,
  className,
}: {
  visibility: WebVisibility
  className?: string | undefined
}) {
  if (!visibility.published) {
    return (
      <span
        className={cn('badge', className)}
        title="No está publicado en elimportadordevehiculos.com"
      >
        <EyeOff size={11} /> Fuera de la web
      </span>
    )
  }

  if (!visibility.visible) {
    return (
      <span
        className={cn('badge badge-rust', className)}
        title={`Marcado como público, pero el sitio no lo muestra: ${visibility.blockers
          .map((b) => b.label)
          .join(' ')}`}
      >
        <EyeOff size={11} /> No se ve
      </span>
    )
  }

  return (
    <span
      className={cn('badge badge-pine', className)}
      title="Visible en elimportadordevehiculos.com"
    >
      <Globe size={11} /> En la web
    </span>
  )
}
