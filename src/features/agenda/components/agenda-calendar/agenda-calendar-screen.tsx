'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useMediaQuery } from '@/hooks/use-media-query'
import { parseDateOnly } from '@/lib/dates'
import {
  createEvent,
  deleteEvent,
  setEventStatus,
  updateEvent,
} from '@/features/agenda/actions'
import type { EventFormInitialValues } from '@/features/agenda/components/agenda-parts/event-form-fields'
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
 * Único borde 'use client' de la vista. `EventQuickDrawer` ahora ve, edita,
 * crea y borra — sigue siendo el único componente con estado del drawer,
 * acá solo se decide QUÉ mostrarle (evento a ver/editar, o un borrador de
 * alta con su fecha por defecto).
 */
export function AgendaCalendarScreen({
  vista,
  fecha,
  todayKey,
  events,
  advisors,
  creators,
  recipientsByEvent,
  profile,
}: {
  vista: CalendarView
  fecha: string
  todayKey: string
  /** Ya acotados por la query al rango visible de la vista activa. */
  events: EventRow[]
  advisors: Pick<Profile, 'id' | 'full_name'>[]
  creators: Pick<Profile, 'id' | 'full_name'>[]
  recipientsByEvent: Record<string, string[]>
  profile: Pick<Profile, 'id' | 'role'>
}) {
  const router = useRouter()
  const isMobile = useMediaQuery('(max-width: 767px)')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [createDraft, setCreateDraft] = useState<{
    defaultDateKey: string
    initial?: EventFormInitialValues
  } | null>(null)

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
  const creatorsById = useMemo(
    () => new Map(creators.map((c) => [c.id, c.full_name])),
    [creators],
  )
  const defaultCreateDateKey = vista === 'dia' ? fecha : todayKey

  function goTo(nextVista: CalendarView, nextFecha: string) {
    router.push(`/agenda?vista=${nextVista}&fecha=${nextFecha}`)
  }

  function openEvent(id: string) {
    setCreateDraft(null)
    setSelectedId(id)
  }

  function openCreate(dateKey: string) {
    setSelectedId(null)
    setCreateDraft({ defaultDateKey: dateKey })
  }

  function openDuplicate(initial: EventFormInitialValues) {
    setSelectedId(null)
    setCreateDraft({
      defaultDateKey: initial.startsAtLocal?.slice(0, 10) ?? todayKey,
      initial,
    })
  }

  function closeDrawer() {
    setSelectedId(null)
    setCreateDraft(null)
  }

  return (
    <div className="space-y-3">
      <AgendaToolbar
        vista={vista}
        title={title}
        onPrev={() => goTo(vista, shiftAnchor(fecha, vista, -1))}
        onNext={() => goTo(vista, shiftAnchor(fecha, vista, 1))}
        onToday={() => goTo(vista, todayKey)}
        onChangeVista={(v) => goTo(v, fecha)}
        onCreate={() => openCreate(defaultCreateDateKey)}
      />

      {vista === 'mes' && (
        <MonthView
          weeks={weeks}
          events={events}
          isMobile={isMobile}
          onOpenEvent={openEvent}
          onPickDay={(k) => goTo('dia', k)}
          onCreateDay={openCreate}
        />
      )}
      {vista === 'semana' && (
        <WeekView days={days} events={events} onOpenEvent={openEvent} />
      )}
      {vista === 'dia' && (
        <DayView fecha={fecha} events={events} onOpenEvent={openEvent} />
      )}

      <EventQuickDrawer
        event={selected}
        createDraft={createDraft}
        onClose={closeDrawer}
        onStatus={setEventStatus}
        onCreate={createEvent}
        onUpdate={updateEvent}
        onDelete={deleteEvent}
        onDuplicate={openDuplicate}
        advisors={advisors}
        currentProfile={profile}
        creatorName={
          selected ? (creatorsById.get(selected.created_by) ?? null) : null
        }
        recipientsByEvent={recipientsByEvent}
      />
    </div>
  )
}
