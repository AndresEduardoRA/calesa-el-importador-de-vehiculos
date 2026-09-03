import { CalendarClock, Eye, MapPin, User } from 'lucide-react'
import { fmtDateTime } from '@/lib/utils'
import type { EventRow, EventVisibility } from '@/types/database'

const statusLabel: Record<string, string> = {
  pending: 'Pendiente',
  completed: 'Completado',
  cancelled: 'Cancelado',
}

const visibilityLabel: Record<EventVisibility, string> = {
  private: 'Privado',
  public: 'Todo el equipo',
  selected: 'Seleccionados',
}

/**
 * Detalle de solo lectura de un evento. Lugar y Notas se muestran siempre
 * (con un texto de respaldo si están vacíos) — a diferencia de la versión
 * anterior, que los ocultaba; sigue al prototipo, que tampoco los oculta.
 * Sin fila de vehículo/lead vinculado: no existe esa columna en `events` ni
 * en el prototipo, así que no hay nada real que mostrar ahí.
 */
export function EventDrawerView({
  event,
  creatorName,
}: {
  event: EventRow
  /** Nombre de quien creó el evento ("Responsable"). null = no se muestra la fila. */
  creatorName: string | null
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="badge text-xs">{statusLabel[event.status]}</span>
        <span className="badge flex items-center gap-1 text-xs">
          <Eye size={11} />
          {visibilityLabel[event.visibility ?? 'private']}
        </span>
      </div>

      <p className="flex items-start gap-1.5 text-sm text-(--color-ink-soft)">
        <CalendarClock size={14} className="mt-0.5 shrink-0" />
        <span>
          {fmtDateTime(event.starts_at)}
          {event.ends_at && <> – {fmtDateTime(event.ends_at)}</>}
        </span>
      </p>

      <p className="flex items-start gap-1.5 text-sm text-(--color-ink-soft)">
        <MapPin size={14} className="mt-0.5 shrink-0" />
        <span>{event.location ?? 'Sin lugar definido.'}</span>
      </p>

      {creatorName && (
        <p className="flex items-start gap-1.5 text-sm text-(--color-ink-soft)">
          <User size={14} className="mt-0.5 shrink-0" />
          <span>
            {creatorName}
            <span className="block text-xs text-(--color-ink-faint)">
              Responsable
            </span>
          </span>
        </p>
      )}

      <div>
        <p className="mb-1.5 text-xs uppercase tracking-wide text-(--color-ink-faint)">
          Notas
        </p>
        <div className="rounded border border-(--color-line) bg-(--color-surface-2) p-3">
          <p className="text-sm whitespace-pre-wrap text-(--color-ink-soft)">
            {event.description ?? 'Sin descripción.'}
          </p>
        </div>
      </div>
    </div>
  )
}
