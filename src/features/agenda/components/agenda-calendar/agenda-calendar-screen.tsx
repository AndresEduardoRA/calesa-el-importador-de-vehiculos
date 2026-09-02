'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useMediaQuery } from '@/hooks/use-media-query'
import { parseDateOnly } from '@/lib/dates'
import { setEventStatus } from '@/features/agenda/actions'
import { EventQuickDrawer } from '@/features/agenda/components/event-quick-drawer'
import {
  computeMonthGrid,
  computeWeekDays,
  formatDayTitle,
  formatMonthTitle,
  formatWeekTitle,
  shiftAnchor,
  type CalendarView,
} from '@/features/agenda/lib/calendar-grid'
import type { EventRow, Profile } from '@/types/database'
import { AgendaToolbar } from './agenda-toolbar'
import { DayView } from './day-view'
import { MonthView } from './month-view'
import { WeekView } from './week-view'

/**
 * Único borde 'use client' de la vista. `EventQuickDrawer` se reusa tal cual
 * como placeholder de detalle — el rediseño del drawer es un prompt
 * separado; acá solo se deja el handler que lo abre, exactamente como ya lo
 * hacían `AgendaListClient`/`AdvisorReminders`.
 */
export function AgendaCalendarScreen({
  vista,
  fecha,
  todayKey,
  events,
  advisors,
}: {
  vista: CalendarView
  fecha: string
  todayKey: string
  /** Ya acotados por la query al rango visible de la vista activa. */
  events: EventRow[]
  advisors: Pick<Profile, 'id' | 'full_name'>[]
}) {
  const router = useRouter()
  const isMobile = useMediaQuery('(max-width: 767px)')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const anchor = useMemo(
    () => parseDateOnly(fecha) ?? parseDateOnly(todayKey)!,
    [fecha, todayKey],
  )
  const weeks = useMemo(
    () => computeMonthGrid(anchor, todayKey),
    [anchor, todayKey],
  )
  const days = useMemo(
    () => computeWeekDays(anchor, todayKey),
    [anchor, todayKey],
  )

  const title =
    vista === 'mes'
      ? formatMonthTitle(anchor)
      : vista === 'semana'
        ? formatWeekTitle(days)
        : formatDayTitle(fecha)

  const selected = events.find((e) => e.id === selectedId) ?? null

  function goTo(nextVista: CalendarView, nextFecha: string) {
    router.push(`/agenda?vista=${nextVista}&fecha=${nextFecha}`)
  }

  return (
    <div className="space-y-3">
      <AgendaToolbar
        vista={vista}
        title={title}
        advisors={advisors}
        onPrev={() => goTo(vista, shiftAnchor(fecha, vista, -1))}
        onNext={() => goTo(vista, shiftAnchor(fecha, vista, 1))}
        onToday={() => goTo(vista, todayKey)}
        onChangeVista={(v) => goTo(v, fecha)}
      />

      {vista === 'mes' && (
        <MonthView
          weeks={weeks}
          events={events}
          isMobile={isMobile}
          onOpenEvent={setSelectedId}
          onPickDay={(k) => goTo('dia', k)}
        />
      )}
      {vista === 'semana' && (
        <WeekView days={days} events={events} onOpenEvent={setSelectedId} />
      )}
      {vista === 'dia' && (
        <DayView fecha={fecha} events={events} onOpenEvent={setSelectedId} />
      )}

      <EventQuickDrawer
        event={selected}
        onClose={() => setSelectedId(null)}
        onStatus={setEventStatus}
      />
    </div>
  )
}
