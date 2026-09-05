import { CheckSquare, Square } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  resolveTaskVisualStatus,
  taskChipDimOpacity,
  TASK_STATUS_TREATMENT,
} from '@/features/agenda/lib/task-status'
import type { AgendaTask } from '@/features/agenda/queries/agenda-tasks'

export type TaskChipVariant = 'month' | 'week'

/**
 * Hermana de `EventChip` para tareas — mezcladas en la misma celda/columna,
 * distinguibles por ESTILO, no solo por color: glifo de checkbox en vez del
 * punto redondo del evento, y en Semana borde izquierdo PUNTEADO (el de
 * evento es sólido) con altura FIJA (`WEEK_VIEW_TASK_MARKER_HEIGHT_PX`, no
 * proporcional a duración — una tarea no tiene una, ver
 * `computeWeekPointLayout`).
 */
export function TaskChip({
  task,
  variant,
  dim,
  nowISO,
  timeLabel,
  style,
  onOpen,
}: {
  task: AgendaTask
  variant: TaskChipVariant
  /** Celdas de arrastre (mes anterior/siguiente en Mes). */
  dim?: boolean
  nowISO: string
  /** Solo variant="week": "09:00", nunca un rango fabricado. */
  timeLabel?: string
  /** Solo variant="week": posición absoluta calculada por WeekView. */
  style?: React.CSSProperties
  onOpen: () => void
}) {
  const visualStatus = resolveTaskVisualStatus(task, nowISO)
  const tokens = TASK_STATUS_TREATMENT[visualStatus]
  const done = task.status === 'completed'
  const CheckIcon = done ? CheckSquare : Square

  function handleClick(e: React.MouseEvent) {
    e.stopPropagation()
    onOpen()
  }

  if (variant === 'week') {
    return (
      <button
        type="button"
        onClick={handleClick}
        style={{ ...style, background: tokens.bg, borderLeftColor: tokens.dot }}
        className="absolute flex items-center gap-1 overflow-hidden rounded-md border-l-[3px] border-dashed px-1.5 text-left"
      >
        <CheckIcon
          size={10}
          className="shrink-0"
          style={{ color: tokens.fg }}
        />
        <span
          className={cn(
            'truncate text-[10.5px] font-semibold',
            done && 'line-through',
          )}
          style={{ color: tokens.fg }}
        >
          {timeLabel ? `${timeLabel} · ${task.title}` : task.title}
        </span>
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      style={{
        background: tokens.bg,
        opacity: taskChipDimOpacity(visualStatus, !!dim),
      }}
      className="flex w-full items-center gap-1.5 overflow-hidden rounded px-1.5 py-0.5 text-left"
    >
      <CheckIcon size={11} className="shrink-0" style={{ color: tokens.dot }} />
      <span
        className={cn(
          'truncate text-[11.5px] font-medium',
          done && 'line-through',
        )}
        style={{ color: tokens.fg }}
      >
        {task.title}
      </span>
    </button>
  )
}
