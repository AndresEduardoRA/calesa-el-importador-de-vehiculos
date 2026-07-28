'use client'

import { CalendarClock, Eye, MapPin } from 'lucide-react'
import { fmtDateTime } from '@/lib/utils'
import type { EventRow, EventVisibility } from '@/types/database'
import type { ActionResult } from '@/features/agenda/types'
import { EventActions } from '../agenda-parts/event-actions'

const statusLabel: Record<string, string> = {
  pending: 'Pendiente',
  completed: 'Completado',
  cancelled: 'Cancelado',
}

const visibilityLabel: Record<EventVisibility, string> = {
  private: 'Privado',
  public: 'Todos',
  selected: 'Seleccionados',
}

/** Detalle completo del evento: lo que la tarjeta ya no muestra, más las acciones. */
export function EventQuickDrawerBody({
  event,
  onStatus,
}: {
  event: EventRow
  onStatus: (
    id: string,
    status: 'pending' | 'completed' | 'cancelled',
  ) => Promise<ActionResult>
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

      {event.location && (
        <p className="flex items-start gap-1.5 text-sm text-(--color-ink-soft)">
          <MapPin size={14} className="mt-0.5 shrink-0" />
          <span>{event.location}</span>
        </p>
      )}

      {event.description && (
        <div className="rounded border border-(--color-line) bg-(--color-surface-2) p-3">
          <p className="whitespace-pre-wrap text-sm text-(--color-ink-soft)">
            {event.description}
          </p>
        </div>
      )}

      <div className="border-t border-(--color-line) pt-3">
        <p className="mb-2 text-xs uppercase tracking-wide text-(--color-ink-faint)">
          Acciones
        </p>
        <EventActions
          id={event.id}
          status={event.status}
          onStatus={onStatus}
          withLabels
        />
      </div>
    </div>
  )
}
