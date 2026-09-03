import { PageHeader } from '@/components/ui/ui'
import { requireProfile } from '@/features/auth/lib/auth'
import { AgendaCalendarScreen } from '@/features/agenda/components/agenda-calendar'
import {
  computeVisibleRange,
  isDateKey,
  type CalendarView,
} from '@/features/agenda/lib/calendar-grid'
import { getAgendaCalendarData } from '@/features/agenda/queries/agenda-calendar'
import { boliviaToday, parseDateOnly, zonedInputToInstant } from '@/lib/dates'

export const dynamic = 'force-dynamic'

function resolveView(raw: string | undefined): CalendarView {
  return raw === 'semana' ? 'semana' : raw === 'dia' ? 'dia' : 'mes'
}

export default async function AgendaPage({
  searchParams,
}: {
  searchParams: Promise<{ vista?: string; fecha?: string }>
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

  const { advisors, events, creators, recipientsByEvent } =
    await getAgendaCalendarData(
      startInstant.toISOString(),
      endInstant.toISOString(),
    )

  return (
    <div className="section space-y-6">
      <PageHeader
        title="Agenda"
        subtitle="Reuniones, visitas y compromisos del equipo."
      />
      <AgendaCalendarScreen
        vista={vista}
        fecha={fecha}
        todayKey={todayKey}
        events={events}
        advisors={advisors}
        creators={creators}
        recipientsByEvent={recipientsByEvent}
        profile={profile}
      />
    </div>
  )
}
