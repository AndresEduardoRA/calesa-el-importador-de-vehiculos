import { boliviaDateKey } from '@/lib/dates'
import {
  formatClockTime,
  formatDayTitle,
  formatDurationShort,
} from '@/features/agenda/lib/calendar-grid'
import { EVENT_VISIBILITY_TREATMENT } from '@/features/agenda/lib/event-visibility'
import type { EventRow } from '@/types/database'

const SECTION_LABEL_CLASS =
  'text-xs uppercase tracking-wide text-(--color-ink-faint)'

/**
 * Exactamente los campos que este drawer y sus hijos tocan (acá,
 * `canManageEvent`, y `eventInitialValues` para editar/duplicar en
 * `EventQuickDrawer`) — no la fila `EventRow` completa. Permite que un
 * caller con una ficha más angosta (la de `chat`, hidratada sin
 * `updated_by`/`created_at`/`updated_at`/`deleted_at`) pase su objeto tal
 * cual. `EventRow` completo sigue siendo asignable (es un superconjunto),
 * así que `AgendaCalendarScreen` no cambia.
 */
export type EventQuickDrawerEvent = Pick<
  EventRow,
  | 'id'
  | 'title'
  | 'description'
  | 'starts_at'
  | 'ends_at'
  | 'location'
  | 'status'
  | 'visibility'
  | 'created_by'
>

/**
 * Detalle de solo lectura de un evento. Lugar y Notas se muestran siempre
 * (con un texto de respaldo si están vacíos) — el prototipo tampoco los
 * oculta. Sin fila de vehículo/lead vinculado: no existe esa columna en
 * `events` ni en el prototipo, así que no hay nada real que mostrar ahí.
 *
 * El estado ya se muestra en el header del drawer (`headerExtra` en
 * `EventQuickDrawer`); acá solo va la visibilidad, doblada en la línea de
 * meta de "Cuándo" — dos pills en el header a la vez amontonan a 380px.
 */
export function EventDrawerView({
  event,
  creatorName,
}: {
  event: EventQuickDrawerEvent
  /** Nombre de quien creó el evento ("Responsable"). null = no se muestra la fila. */
  creatorName: string | null
}) {
  const dateKey = boliviaDateKey(event.starts_at)
  const startClock = formatClockTime(event.starts_at)
  const timeRange = event.ends_at
    ? `${startClock}–${formatClockTime(event.ends_at)}`
    : startClock
  const durationText = event.ends_at
    ? formatDurationShort(
        Math.max(
          0,
          Math.round(
            (new Date(event.ends_at).getTime() -
              new Date(event.starts_at).getTime()) /
              60_000,
          ),
        ),
      )
    : 'hora puntual'
  const meta = [
    formatDayTitle(dateKey),
    durationText,
    EVENT_VISIBILITY_TREATMENT[event.visibility ?? 'private'].label,
  ].join(' · ')

  return (
    <div className="space-y-5">
      <div className="overflow-hidden rounded-xl border border-(--color-line)">
        <div className="border-b border-(--color-line) bg-(--color-paper-soft) p-3.5">
          <p className={`mb-1.5 ${SECTION_LABEL_CLASS}`}>Cuándo</p>
          <p className="font-mono text-lg font-medium tracking-tight text-(--color-ink)">
            {timeRange}
          </p>
          <p className="mt-0.5 text-sm text-(--color-ink-faint)">{meta}</p>
        </div>
        <div className="divide-y divide-(--color-line)">
          <div className="grid grid-cols-[88px_1fr] gap-2 p-3">
            <span className="text-sm text-(--color-ink-faint)">Lugar</span>
            <span className="text-sm">
              {event.location ?? 'Sin lugar definido.'}
            </span>
          </div>
          {creatorName && (
            <div className="grid grid-cols-[88px_1fr] gap-2 p-3">
              <span className="text-sm text-(--color-ink-faint)">
                Responsable
              </span>
              <span className="text-sm">{creatorName}</span>
            </div>
          )}
        </div>
      </div>

      <div>
        <p className={`mb-1.5 ${SECTION_LABEL_CLASS}`}>Notas</p>
        <p className="text-sm whitespace-pre-wrap text-(--color-ink-soft)">
          {event.description ?? 'Sin descripción.'}
        </p>
      </div>
    </div>
  )
}
