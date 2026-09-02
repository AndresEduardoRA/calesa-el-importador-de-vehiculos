import { ChevronLeft, ChevronRight } from 'lucide-react'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { createEvent } from '@/features/agenda/actions'
import { NewEventForm } from '@/features/agenda/components/agenda-parts'
import type { CalendarView } from '@/features/agenda/lib/calendar-grid'
import type { Profile } from '@/types/database'

const VIEW_OPTIONS = [
  { value: 'mes', label: 'Mes' },
  { value: 'semana', label: 'Semana' },
  { value: 'dia', label: 'Día' },
]

/**
 * A propósito NO incluye el stack de avatares de asesores ni el botón
 * "Estado" del prototipo: ninguno tiene onClick en el propio prototipo, y
 * representan un filtro por asesor que no existe hoy en la app real.
 */
export function AgendaToolbar({
  vista,
  title,
  advisors,
  onPrev,
  onNext,
  onToday,
  onChangeVista,
}: {
  vista: CalendarView
  title: string
  advisors: Pick<Profile, 'id' | 'full_name'>[]
  onPrev: () => void
  onNext: () => void
  onToday: () => void
  onChangeVista: (v: CalendarView) => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex flex-none items-center gap-2">
        <div className="flex overflow-hidden rounded-lg border border-(--color-line) bg-(--color-card-bg)">
          <button
            type="button"
            onClick={onPrev}
            aria-label="Período anterior"
            className="flex h-8 w-8 items-center justify-center text-(--color-ink-soft) hover:bg-(--color-surface-2)"
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            onClick={onToday}
            className="border-x border-(--color-line) px-3 text-sm font-medium text-(--color-ink-soft) hover:bg-(--color-surface-2)"
          >
            Hoy
          </button>
          <button
            type="button"
            onClick={onNext}
            aria-label="Período siguiente"
            className="flex h-8 w-8 items-center justify-center text-(--color-ink-soft) hover:bg-(--color-surface-2)"
          >
            <ChevronRight size={16} />
          </button>
        </div>
        <p className="text-[15px] font-semibold text-(--color-ink)">{title}</p>
      </div>

      <SegmentedControl
        ariaLabel="Vista del calendario"
        options={VIEW_OPTIONS}
        value={vista}
        onChange={(v) => onChangeVista(v as CalendarView)}
        size="sm"
      />

      <div className="ml-auto">
        <NewEventForm action={createEvent} advisors={advisors} />
      </div>
    </div>
  )
}
