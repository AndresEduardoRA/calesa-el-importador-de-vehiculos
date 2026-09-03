import { ChevronLeft, ChevronRight } from 'lucide-react'
import { SegmentedControl } from '@/components/ui/segmented-control'
import type { CalendarView } from '@/features/agenda/lib/calendar-grid'

const VIEW_OPTIONS = [
  { value: 'mes', label: 'Mes' },
  { value: 'semana', label: 'Semana' },
  { value: 'dia', label: 'Día' },
]

/**
 * Primera fila de la card del calendario (no una fila suelta por encima):
 * título del período + subtítulo (conteo de eventos), grupo ‹Hoy›, y el
 * selector Mes/Semana/Día empujado a la derecha con `ml-auto`.
 *
 * A propósito NO incluye el stack de avatares de asesores ni el botón
 * "Estado" del prototipo: ninguno tiene onClick en el propio prototipo, y
 * representan un filtro por asesor que no existe hoy en la app real.
 *
 * "Nuevo evento" no vive acá — es el botón primario de la pantalla, vive en
 * el header de página (`AgendaHeaderActions`, montado por
 * `AgendaCalendarScreen`).
 */
export function AgendaToolbar({
  vista,
  title,
  subtitle,
  onPrev,
  onNext,
  onToday,
  onChangeVista,
}: {
  vista: CalendarView
  title: string
  subtitle: string
  onPrev: () => void
  onNext: () => void
  onToday: () => void
  onChangeVista: (v: CalendarView) => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-(--color-line) bg-(--color-card-bg) px-4 py-3.5">
      <div className="flex-1">
        <p className="text-[19px] font-semibold text-(--color-ink)">{title}</p>
        <p className="mt-0.5 text-[12.5px] text-(--color-ink-faint)">
          {subtitle}
        </p>
      </div>

      <div className="flex flex-none items-center overflow-hidden rounded-lg border border-(--color-line)">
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

      <SegmentedControl
        ariaLabel="Vista del calendario"
        options={VIEW_OPTIONS}
        value={vista}
        onChange={(v) => onChangeVista(v as CalendarView)}
        size="sm"
        className="ml-auto"
      />
    </div>
  )
}
