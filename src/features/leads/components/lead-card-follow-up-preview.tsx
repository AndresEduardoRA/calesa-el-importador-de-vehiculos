import { followUpTypeLabel, relativeTime } from '@/lib/utils'
import { FOLLOW_UP_ICON } from '@/features/leads/lib/follow-up-format'
import type { FollowUpType } from '@/types/database'

/**
 * Línea "cuándo + de qué fue" del último seguimiento de un lead, compartida
 * por la card del listado y la del tablero de oportunidades — la lógica no
 * tiene motivo para divergir entre las dos vistas, a diferencia del resto de
 * la card.
 *
 * Geometría: a diferencia de `VisitedBadgeSlot` (dos variantes de ancho
 * conocido, reservable), el resumen es texto libre sin cota superior — se
 * acota con `max-w` + `truncate` en vez de reservar espacio exacto, así la
 * fila nunca cambia de alto (una sola línea), solo se recorta el contenido.
 */
export function LeadCardFollowUpPreview({
  at,
  summary,
  type,
  className,
}: {
  at: string | null
  summary: string | null
  type: FollowUpType | null
  className?: string | undefined
}) {
  if (!at) {
    return (
      <p className={className}>
        <span className="text-(--color-ink-faint)">Ninguno</span>
      </p>
    )
  }
  return (
    <p className={`flex min-w-0 items-center gap-1 ${className ?? ''}`}>
      {type && <span className="shrink-0">{FOLLOW_UP_ICON[type]}</span>}
      <span className="max-w-[160px] truncate">
        {summary || (type ? followUpTypeLabel[type] : 'Seguimiento')}
      </span>
      <span className="shrink-0 text-(--color-ink-faint)">
        · {relativeTime(at)}
      </span>
    </p>
  )
}
