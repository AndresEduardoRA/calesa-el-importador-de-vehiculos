import { CheckSquare, ChevronRight, Square } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatClockTime } from '@/features/agenda/lib/calendar-grid'
import {
  resolveTaskVisualStatus,
  TASK_STATUS_TREATMENT,
} from '@/features/agenda/lib/task-status'
import type { AgendaTask } from '@/features/agenda/queries/agenda-tasks'

/**
 * Fila de la vista Día para una tarea — hermana de `DayEventRow`, archivo
 * propio (no la reusa): el bloque de hora muestra solo `formatClockTime` +
 * "Vence" en vez de `formatEventTimeMeta` (que fabricaría una duración que
 * una tarea no tiene), y el ícono de checkbox reemplaza cualquier noción de
 * visibilidad/lugar, que una tarea no tiene.
 */
export function TaskRow({
  task,
  nowISO,
  assigneeName,
  onOpen,
}: {
  task: AgendaTask
  nowISO: string
  /** null si el responsable no está en `people` (no debe imprimir "undefined"). */
  assigneeName: string | null
  onOpen: () => void
}) {
  const visualStatus = resolveTaskVisualStatus(task, nowISO)
  const tokens = TASK_STATUS_TREATMENT[visualStatus]
  const done = task.status === 'completed'
  const CheckIcon = done ? CheckSquare : Square

  return (
    <button type="button" onClick={onOpen} className="w-full text-left">
      <div className="flex items-stretch overflow-hidden rounded-[10px] border border-(--color-line) bg-(--color-card-bg) transition-colors hover:border-(--color-line-strong) hover:shadow-theme-sm">
        <span
          className="w-[5px] flex-none"
          style={{ background: tokens.dot, opacity: tokens.dotOpacity }}
        />

        <div className="flex w-[86px] flex-none flex-col items-center justify-center gap-0.5 border-r border-(--color-line) bg-(--color-section-bg) px-2 py-2.5 text-center">
          <span className="font-mono text-[15px] font-medium tracking-tight text-(--color-ink)">
            {formatClockTime(task.due_at)}
          </span>
          <span className="text-[10.5px] text-(--color-ink-faint)">Vence</span>
        </div>

        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <CheckIcon
              size={13}
              className="shrink-0"
              style={{ color: tokens.dot }}
            />
            <span
              className={cn(
                'min-w-0 flex-1 truncate text-[14.5px] font-semibold tracking-tight',
                done && 'line-through',
              )}
              style={{
                color: done ? 'var(--color-ink-faint)' : 'var(--color-ink)',
              }}
            >
              {task.title}
            </span>
            <span
              className="flex-none rounded-[5px] px-1.5 py-0.5 text-[10.5px] font-semibold"
              style={{ background: tokens.bg, color: tokens.fg }}
            >
              {tokens.label}
            </span>
          </div>

          {assigneeName && (
            <div className="flex items-center gap-2 overflow-hidden pl-[21px] text-[12.5px] text-(--color-ink-soft)">
              <span className="truncate">{assigneeName}</span>
            </div>
          )}
        </div>

        <div className="flex w-[38px] flex-none items-center justify-center text-(--color-ink-faint)">
          <ChevronRight size={14} />
        </div>
      </div>
    </button>
  )
}
