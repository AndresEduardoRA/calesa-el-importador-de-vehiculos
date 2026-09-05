'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { PageHeader } from '@/components/ui/ui'
import { useMediaQuery } from '@/hooks/use-media-query'
import { boliviaDateKey, parseDateOnly } from '@/lib/dates'
import {
  createEvent,
  createAgendaTask,
  deleteEvent,
  setEventStatus,
  setTaskStatus,
  updateAgendaTask,
  updateEvent,
} from '@/features/agenda/actions'
import type { EventFormInitialValues } from '@/features/agenda/components/agenda-parts/event-form-fields'
import { EventQuickDrawer } from '@/features/agenda/components/event-quick-drawer'
import { TaskQuickDrawer } from '@/features/agenda/components/task-quick-drawer'
import { useNow } from '@/features/agenda/hooks/use-now'
import {
  computeMonthGrid,
  computeWeekDays,
  formatDayTitle,
  formatMonthTitle,
  formatPeriodSubtitle,
  formatWeekTitle,
  inCurrentMonthDateKeys,
  shiftAnchor,
  type CalendarView,
} from '@/features/agenda/lib/calendar-grid'
import type { AgendaTask } from '@/features/agenda/queries/agenda-tasks'
import type { EventRow, Profile } from '@/types/database'
import { AgendaHeaderActions } from './agenda-header-actions'
import { AgendaToolbar } from './agenda-toolbar'
import { DayView } from './day-view'
import { MonthView } from './month-view'
import { StatusLegend } from './status-legend'
import { WeekView } from './week-view'

/**
 * Único borde 'use client' de la vista. `EventQuickDrawer` ahora ve, edita,
 * crea y borra — sigue siendo el único componente con estado del drawer,
 * acá solo se decide QUÉ mostrarle (evento a ver/editar, o un borrador de
 * alta con su fecha por defecto). El `PageHeader` se monta acá (no en
 * `page.tsx`) para que su botón "Nuevo evento" pueda disparar el mismo
 * `openCreate` que usa el resto de la pantalla, sin duplicar el camino de
 * alta ni compartir estado entre dos client components hermanos.
 */
export function AgendaCalendarScreen({
  vista,
  fecha,
  todayKey,
  events,
  tasks,
  advisors,
  creators,
  people,
  recipientsByEvent,
  conversationIdByTask,
  profile,
  headerCounts,
  initialSelectedEventId = null,
  initialSelectedTaskId = null,
}: {
  vista: CalendarView
  fecha: string
  todayKey: string
  /** Ya acotados por la query al rango visible de la vista activa. */
  events: EventRow[]
  tasks: AgendaTask[]
  advisors: Pick<Profile, 'id' | 'full_name'>[]
  creators: Pick<Profile, 'id' | 'full_name'>[]
  /** Responsable+creador de las tareas traídas, ver `getAgendaTasksData`. */
  people: Pick<Profile, 'id' | 'full_name'>[]
  recipientsByEvent: Record<string, string[]>
  /** task_id → conversation_id, solo tareas nacidas en un chat. */
  conversationIdByTask: Record<string, string>
  profile: Pick<Profile, 'id' | 'role'>
  /** "Hoy"/"esta semana" reales, ver `getAgendaHeaderCounts` — solo eventos. */
  headerCounts: { today: number; week: number }
  /**
   * Deep link desde el chat (`?evento=<id>`, `ChatFichaDrawer`/"Ver en
   * agenda"): siembra el drawer ya abierto si el evento está en `events`
   * (ya acotado a la vista/fecha a la que ese link navegó). Si no está
   * (visibilidad no personal, o quedó fuera del rango) simplemente no abre
   * nada — la página igual muestra el calendario normal, nunca vacía.
   */
  initialSelectedEventId?: string | null
  initialSelectedTaskId?: string | null
}) {
  const router = useRouter()
  const isMobile = useMediaQuery('(max-width: 767px)')
  const nowISO = useNow()
  const [selectedId, setSelectedId] = useState<string | null>(
    initialSelectedEventId,
  )
  const [createDraft, setCreateDraft] = useState<{
    defaultDateKey: string
    initial?: EventFormInitialValues
  } | null>(null)
  // Estado separado del de eventos (no una unión discriminada) — mismo
  // criterio que dos drawers independientes en vez de uno polimórfico: cada
  // uno se abre limpiando el estado del otro, mutuamente excluyentes por
  // construcción.
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(
    initialSelectedTaskId,
  )
  const [createTaskDraft, setCreateTaskDraft] = useState<{
    defaultDateKey: string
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

  const periodEventCount = useMemo(() => {
    if (vista === 'mes') {
      const monthKeys = inCurrentMonthDateKeys(weeks)
      return events.filter((e) => monthKeys.has(boliviaDateKey(e.starts_at)))
        .length
    }
    if (vista === 'dia') {
      return events.filter((e) => boliviaDateKey(e.starts_at) === fecha).length
    }
    return events.length // semana: ya acotado por la query
  }, [vista, weeks, events, fecha])
  const periodSubtitle = formatPeriodSubtitle(vista, periodEventCount)

  const selected = events.find((e) => e.id === selectedId) ?? null
  const selectedTask = tasks.find((t) => t.id === selectedTaskId) ?? null
  const creatorsById = useMemo(
    () => new Map(creators.map((c) => [c.id, c.full_name])),
    [creators],
  )
  const peopleById = useMemo(
    () => new Map(people.map((p) => [p.id, p.full_name])),
    [people],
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

  function openTask(id: string) {
    setCreateTaskDraft(null)
    setSelectedTaskId(id)
  }

  function openCreateTask(dateKey: string) {
    setSelectedTaskId(null)
    setCreateTaskDraft({ defaultDateKey: dateKey })
  }

  function closeTaskDrawer() {
    setSelectedTaskId(null)
    setCreateTaskDraft(null)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Agenda"
        subtitle="Reuniones, visitas y compromisos del equipo."
        action={
          <AgendaHeaderActions
            todayCount={headerCounts.today}
            weekCount={headerCounts.week}
            onCreate={() => openCreate(defaultCreateDateKey)}
            onCreateTask={() => openCreateTask(defaultCreateDateKey)}
          />
        }
      />

      <div className="overflow-hidden rounded-2xl border border-(--color-line) bg-(--color-card-bg) shadow-theme-sm">
        <AgendaToolbar
          vista={vista}
          title={title}
          subtitle={periodSubtitle}
          onPrev={() => goTo(vista, shiftAnchor(fecha, vista, -1))}
          onNext={() => goTo(vista, shiftAnchor(fecha, vista, 1))}
          onToday={() => goTo(vista, todayKey)}
          onChangeVista={(v) => goTo(v, fecha)}
        />

        {vista === 'mes' && (
          <MonthView
            weeks={weeks}
            events={events}
            tasks={tasks}
            isMobile={isMobile}
            nowISO={nowISO}
            onOpenEvent={openEvent}
            onOpenTask={openTask}
            onPickDay={(k) => goTo('dia', k)}
            onCreateDay={openCreate}
          />
        )}
        {vista === 'semana' && (
          <WeekView
            days={days}
            events={events}
            tasks={tasks}
            nowISO={nowISO}
            onOpenEvent={openEvent}
            onOpenTask={openTask}
          />
        )}
        {vista === 'dia' && (
          <div className="p-4">
            <DayView
              fecha={fecha}
              events={events}
              tasks={tasks}
              creatorsById={creatorsById}
              peopleById={peopleById}
              nowISO={nowISO}
              onOpenEvent={openEvent}
              onOpenTask={openTask}
              onCreateDay={openCreate}
            />
          </div>
        )}
      </div>

      <StatusLegend />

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

      <TaskQuickDrawer
        task={selectedTask}
        createDraft={createTaskDraft}
        onClose={closeTaskDrawer}
        onStatus={setTaskStatus}
        onCreate={createAgendaTask}
        onUpdate={updateAgendaTask}
        advisors={advisors}
        currentProfile={profile}
        assigneeName={
          selectedTask
            ? (peopleById.get(selectedTask.assignee_id) ?? null)
            : null
        }
        creatorName={
          selectedTask
            ? (peopleById.get(selectedTask.created_by) ?? null)
            : null
        }
        conversationId={
          selectedTask ? (conversationIdByTask[selectedTask.id] ?? null) : null
        }
        nowISO={nowISO}
      />
    </div>
  )
}
