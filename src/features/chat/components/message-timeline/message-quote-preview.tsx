import { X } from 'lucide-react'
import { quoteReferenceLabel } from '@/features/cotizaciones/lib/quote-pairs'
import { cn } from '@/lib/utils'
import {
  FICHA_META,
  fichaPurgedText,
  NO_ACCESS_TEXT,
  type FichaKind,
} from './message-card'
import type { ChatMessageWithRefs } from '@/features/chat/types'

/**
 * Título mínimo de la ficha citada — EXACTAMENTE los mismos campos que ya
 * muestra `MessageCard` para esa ficha, nunca más: la cita de una respuesta
 * no puede filtrar nada que el lector no vea ya abriendo la ficha original.
 */
function quoteFichaTitle(target: ChatMessageWithRefs): string | null {
  switch (target.kind as FichaKind) {
    case 'event':
      return target.event?.title ?? null
    case 'task':
      return target.task?.title ?? null
    case 'vehicle':
      return target.vehicle?.name ?? null
    case 'lead':
      return target.lead?.full_name ?? null
    case 'quote':
      // Sin título ni cliente no hay nada que citar (`null`, como siempre); con ellos, el mismo rótulo que la burbuja.
      return target.quote &&
        (target.quote.title ?? target.quote.lead_name) != null
        ? quoteReferenceLabel(target.quote)
        : null
    default:
      return null
  }
}

/**
 * Cita de un mensaje — arriba de una respuesta (clicable, salta al original
 * vía `onClick`) o arriba del composer mientras se redacta una respuesta
 * (`dismissible`, con su "×"). Nunca las dos cosas a la vez: quien la usa
 * elige un modo u otro (ver `MessageBubble`/`MessageComposer`).
 *
 * `target` es el `reply_to` YA RESUELTO por `hydrateChatMessages` bajo la
 * sesión de quien mira ESTA respuesta — nunca un título cacheado del
 * remitente original. `wasDeleted` (mensaje citado borrado en soft-delete),
 * "ficha sin acceso" (mensaje vivo, pero su evento/tarea/vehículo/lead/
 * cotización no resolvió para este lector) y "ficha huérfana" (el vehículo o
 * la cotización se purgaron, §6.4) son tres estados distintos, pero los dos
 * últimos reusan literalmente el texto de `MessageCard` —`NO_ACCESS_TEXT` y
 * `fichaPurgedText`— en vez de redactar el suyo: la misma regla de "omitido,
 * nunca inventado" que ya protege la ficha original.
 */
export function MessageQuotePreview({
  target,
  wasDeleted,
  onClick,
  dismissible,
  onDismiss,
}: {
  target: ChatMessageWithRefs | undefined
  wasDeleted: boolean
  onClick?: () => void
  dismissible?: boolean
  onDismiss?: () => void
}) {
  const className = cn(
    'flex w-full min-w-0 items-start gap-2 overflow-hidden rounded-lg border-l-[3px] border-(--color-copper) bg-(--color-surface-2) px-2.5 py-1.5 text-left',
    onClick && 'transition-colors hover:bg-(--color-surface-3)',
  )

  const content =
    wasDeleted || !target ? (
      <p className="text-xs italic text-(--color-ink-faint)">
        Mensaje eliminado
      </p>
    ) : target.kind === 'text' ? (
      <>
        <p className="text-[11px] font-semibold text-(--color-copper-ink)">
          {target.sender_name ?? 'Usuario eliminado'}
        </p>
        <p className="line-clamp-2 text-xs text-(--color-ink-soft)">
          {target.body}
        </p>
      </>
    ) : (
      (() => {
        const meta = FICHA_META[target.kind as FichaKind]
        const title = quoteFichaTitle(target)
        const missing = fichaPurgedText(target) ?? NO_ACCESS_TEXT
        return (
          <div className="flex min-w-0 items-center gap-1.5 text-xs text-(--color-ink-soft)">
            <meta.Icon size={12} className="shrink-0" />
            {title ? (
              <span className="truncate">
                <span className="font-semibold">{meta.label}:</span> {title}
              </span>
            ) : (
              <span className="truncate italic text-(--color-ink-faint)">
                {meta.label} · {missing}
              </span>
            )}
          </div>
        )
      })()
    )

  const dismissButton = dismissible && (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        onDismiss?.()
      }}
      aria-label="Cancelar respuesta"
      className="shrink-0 rounded p-0.5 text-(--color-ink-faint) hover:text-(--color-ink)"
    >
      <X size={14} />
    </button>
  )

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={className}>
        <div className="min-w-0 flex-1">{content}</div>
        {dismissButton}
      </button>
    )
  }

  return (
    <div className={className}>
      <div className="min-w-0 flex-1">{content}</div>
      {dismissButton}
    </div>
  )
}
