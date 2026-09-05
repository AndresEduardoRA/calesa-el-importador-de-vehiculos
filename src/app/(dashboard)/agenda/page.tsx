import { requireProfile } from '@/features/auth/lib/auth'
import { AgendaCalendarScreen } from '@/features/agenda/components/agenda-calendar'
import {
  computeVisibleRange,
  isDateKey,
  type CalendarView,
} from '@/features/agenda/lib/calendar-grid'
import {
  getAgendaCalendarData,
  getAgendaHeaderCounts,
} from '@/features/agenda/queries/agenda-calendar'
import { getAgendaTasksData } from '@/features/agenda/queries/agenda-tasks'
import { boliviaToday, parseDateOnly, zonedInputToInstant } from '@/lib/dates'

export const dynamic = 'force-dynamic'

function resolveView(raw: string | undefined): CalendarView {
  return raw === 'semana' ? 'semana' : raw === 'dia' ? 'dia' : 'mes'
}

export default async function AgendaPage({
  searchParams,
}: {
  searchParams: Promise<{
    vista?: string
    fecha?: string
    evento?: string
    tarea?: string
  }>
}) {
  const sp = await searchParams
  const profile = await requireProfile()

  const todayKey = boliviaToday()
  const vista = resolveView(sp.vista)
  const fecha = isDateKey(sp.fecha) ? sp.fecha : todayKey

  const anchor = parseDateOnly(fecha) ?? parseDateOnly(todayKey)!
  const range = computeVisibleRange(vista, anchor)
  const startInstant = zonedInputToInstant(
    parseDateOnly(range.startKey)!,
    'America/La_Paz',
  )
  const endInstant = zonedInputToInstant(
    parseDateOnly(range.endKeyExclusive)!,
    'America/La_Paz',
  )

  // Rango de "hoy"/"esta semana" real (no el `anchor` navegado) — el chip
  // del header necesita un número siempre correcto, no acotado a la vista
  // activa (ver `getAgendaHeaderCounts`).
  const todayAnchor = parseDateOnly(todayKey)!
  const todayRange = computeVisibleRange('dia', todayAnchor)
  const weekRange = computeVisibleRange('semana', todayAnchor)
  const todayStartInstant = zonedInputToInstant(
    parseDateOnly(todayRange.startKey)!,
    'America/La_Paz',
  )
  const todayEndInstant = zonedInputToInstant(
    parseDateOnly(todayRange.endKeyExclusive)!,
    'America/La_Paz',
  )
  const weekStartInstant = zonedInputToInstant(
    parseDateOnly(weekRange.startKey)!,
    'America/La_Paz',
  )
  const weekEndInstant = zonedInputToInstant(
    parseDateOnly(weekRange.endKeyExclusive)!,
    'America/La_Paz',
  )

  const [
    { advisors, events, creators, recipientsByEvent },
    headerCounts,
    { tasks, people, conversationIdByTask },
  ] = await Promise.all([
    getAgendaCalendarData(startInstant.toISOString(), endInstant.toISOString()),
    getAgendaHeaderCounts(
      todayStartInstant.toISOString(),
      todayEndInstant.toISOString(),
      weekStartInstant.toISOString(),
      weekEndInstant.toISOString(),
    ),
    getAgendaTasksData(
      startInstant.toISOString(),
      endInstant.toISOString(),
      profile.id,
    ),
  ])

  return (
    <div className="section">
      <AgendaCalendarScreen
        vista={vista}
        fecha={fecha}
        todayKey={todayKey}
        events={events}
        tasks={tasks}
        advisors={advisors}
        creators={creators}
        people={people}
        recipientsByEvent={recipientsByEvent}
        conversationIdByTask={conversationIdByTask}
        profile={profile}
        headerCounts={headerCounts}
        initialSelectedEventId={sp.evento ?? null}
        initialSelectedTaskId={sp.tarea ?? null}
      />
    </div>
  )
}
