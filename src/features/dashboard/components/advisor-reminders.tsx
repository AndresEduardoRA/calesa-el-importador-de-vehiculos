'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarDays, User, Car } from 'lucide-react'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { EmptyState } from '@/components/ui/ui'
import { richTextToPlainText } from '@/lib/rich-text'
import {
  markVisited,
  useVisitedSnapshot,
  type VisitedKind,
} from '@/lib/visited-store'
import { EventCard } from '@/features/agenda/components/event-card'
import { EventQuickDrawer } from '@/features/agenda/components/event-quick-drawer'
import { NewEventForm } from '@/features/agenda/components/agenda-parts'
import { createEvent, setEventStatus } from '@/features/agenda/actions'
import {
  reminderBucket,
  type ReminderBucket,
} from '@/features/dashboard/lib/reminder-bucket'
import type { AdvisorReminder } from '@/features/dashboard/queries/advisor-reminders'
import type { FollowUpStatus } from '@/types/database'

const STATUS_OPTIONS = [
  { value: 'pending', label: 'Pendientes' },
  { value: 'completed', label: 'Completados' },
  { value: 'cancelled', label: 'Cancelados' },
]

const BUCKET_ORDER: ReminderBucket[] = ['vencido', 'hoy', 'proximo']
const BUCKET_TITLE: Record<ReminderBucket, string> = {
  vencido: 'Vencidos',
  hoy: 'Hoy',
  proximo: 'Próximos',
}

const EMPTY_COPY: Record<
  FollowUpStatus,
  { title: string; description: string }
> = {
  pending: {
    title: 'Sin recordatorios pendientes',
    description: 'Nada por hacer por ahora — crea uno con "Nuevo evento".',
  },
  completed: {
    title: 'Sin recordatorios completados',
    description: 'No hay recordatorios completados en los últimos 30 días.',
  },
  cancelled: {
    title: 'Sin recordatorios cancelados',
    description: 'No hay recordatorios cancelados en los últimos 30 días.',
  },
}

function reminderTitle(reminder: AdvisorReminder): string {
  if (reminder.origin === 'event') {
    return reminder.event.title
  }
  return reminder.followUp.summary
}

function reminderSubtitle(reminder: AdvisorReminder): string | undefined {
  if (reminder.origin === 'event') {
    return reminder.event.location ?? reminder.event.description ?? undefined
  }
  if (reminder.origin === 'lead_follow_up') {
    return reminder.leadName
  }
  return reminder.vehicleLabel
}

function reminderHref(reminder: AdvisorReminder): string | null {
  if (reminder.origin === 'lead_follow_up') {
    return `/leads?lead=${reminder.leadId}&ltab=seguimientos`
  }
  if (reminder.origin === 'vehicle_follow_up') {
    return `/vehiculos?vehiculo=${reminder.vehicleId}&vtab=seguimientos`
  }
  return null
}

/**
 * Nota del preview de la tarjeta. `EventCard` la pinta como texto plano con
 * `line-clamp-2` y es compartida con agenda y con los seguimientos de
 * vehículos, así que el detalle de un lead en HTML se aplana en vez de
 * renderizarse con formato.
 */
/**
 * A qué entidad apunta el recordatorio, para el historial de "visitado". Un
 * follow-up no es una entidad propia: abre el lead o el vehículo, así que
 * comparte marca con `/leads` y `/vehiculos`.
 */
function reminderVisitedRef(reminder: AdvisorReminder): {
  kind: VisitedKind
  id: string
} {
  if (reminder.origin === 'lead_follow_up') {
    return { kind: 'lead', id: reminder.leadId }
  }
  if (reminder.origin === 'vehicle_follow_up') {
    return { kind: 'vehicle', id: reminder.vehicleId }
  }
  return { kind: 'event', id: reminder.id }
}

function reminderNote(reminder: AdvisorReminder): { note: string } | null {
  if (reminder.origin === 'event') {
    return null
  }
  const detail = reminder.followUp.detail
  if (!detail) {
    return null
  }
  if (
    reminder.origin === 'lead_follow_up' &&
    reminder.followUp.detail_format === 'html'
  ) {
    return { note: richTextToPlainText(detail) }
  }
  return { note: detail }
}

/**
 * Feed de recordatorios del inicio del asesor: mezcla eventos de agenda con
 * follow_ups de leads y vehículos (`getAdvisorReminders`). Los eventos abren
 * el `EventQuickDrawer` de agenda tal cual (reusado); los follow_ups
 * navegan al drawer que ya existe en `/leads` o `/vehiculos` — no se
 * construye una mutación de estado nueva para ellos.
 */
export function AdvisorReminders({
  reminders,
  status,
  truncated,
}: {
  reminders: AdvisorReminder[]
  status: FollowUpStatus
  truncated: boolean
}) {
  const router = useRouter()
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null)
  const visited = useVisitedSnapshot()
  const selectedEventReminder = reminders.find(
    (r): r is Extract<AdvisorReminder, { origin: 'event' }> =>
      r.origin === 'event' && r.id === selectedEventId,
  )
  const selectedEvent = selectedEventReminder?.event ?? null

  function renderCard(reminder: AdvisorReminder, urgent = false) {
    const href = reminderHref(reminder)
    const subtitle = reminderSubtitle(reminder)
    const ref = reminderVisitedRef(reminder)
    const visitedAt = visited.at(ref.kind, ref.id)
    const lastVisitedAt = visited.lastAt(ref.kind)
    return (
      <EventCard
        key={`${reminder.origin}-${reminder.id}`}
        title={reminderTitle(reminder)}
        date={reminder.date}
        dim={status !== 'pending'}
        urgent={urgent}
        external={href != null}
        {...(reminder.origin === 'event'
          ? { originLabel: 'Agenda', originIcon: <CalendarDays size={12} /> }
          : reminder.origin === 'lead_follow_up'
            ? { originLabel: 'Lead', originIcon: <User size={12} /> }
            : { originLabel: 'Vehículo', originIcon: <Car size={12} /> })}
        {...(subtitle ? { subtitle } : {})}
        {...(reminderNote(reminder) ?? {})}
        visitedAt={visitedAt}
        isLastVisited={visitedAt != null && visitedAt === lastVisitedAt}
        onOpen={() => {
          markVisited(ref.kind, ref.id)
          if (href) {
            router.push(href)
          } else {
            setSelectedEventId(reminder.id)
          }
        }}
      />
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SegmentedControl
          ariaLabel="Filtro de recordatorios"
          options={STATUS_OPTIONS}
          value={status}
          onChange={(v) =>
            router.push(
              v === 'pending' ? '/dashboard' : `/dashboard?estado=${v}`,
            )
          }
        />
        <NewEventForm action={createEvent} />
      </div>

      {reminders.length === 0 ? (
        <EmptyState
          icon={<CalendarDays size={32} />}
          title={EMPTY_COPY[status].title}
          description={EMPTY_COPY[status].description}
        />
      ) : status === 'pending' ? (
        BUCKET_ORDER.map((bucket) => {
          const items = reminders.filter(
            (r) => reminderBucket(r.date) === bucket,
          )
          if (items.length === 0) {
            return null
          }
          return (
            <section key={bucket} className="space-y-2">
              <h3 className="text-sm font-semibold text-(--color-ink-soft)">
                {BUCKET_TITLE[bucket]}
              </h3>
              <div className="grid gap-3">
                {items.map((r) => renderCard(r, bucket === 'vencido'))}
              </div>
            </section>
          )
        })
      ) : (
        <div className="grid gap-3">{reminders.map((r) => renderCard(r))}</div>
      )}

      {truncated && (
        <p className="text-center text-xs text-(--color-ink-faint)">
          Mostrando los {reminders.length} más recientes.
        </p>
      )}

      <EventQuickDrawer
        event={selectedEvent}
        onClose={() => setSelectedEventId(null)}
        onStatus={setEventStatus}
      />
    </div>
  )
}
