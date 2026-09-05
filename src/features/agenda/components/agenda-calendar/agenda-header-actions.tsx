import { Plus } from 'lucide-react'

/**
 * Chip de contadores ("hoy"/"esta semana", siempre reales — ver
 * `getAgendaHeaderCounts`, no acotados al rango de la vista activa; solo
 * cuenta eventos, a propósito — límite deliberado, no suma tareas) + los dos
 * botones de alta de la pantalla. "Nuevo evento" sigue siendo el primario;
 * "Nueva tarea" es el único punto de entrada para crear una tarea suelta en
 * esta pasada (sin "+" por celda de Mes ni botón en el vacío de Día).
 */
export function AgendaHeaderActions({
  todayCount,
  weekCount,
  onCreate,
  onCreateTask,
}: {
  todayCount: number
  weekCount: number
  onCreate: () => void
  onCreateTask: () => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex h-9 items-center gap-2 rounded-lg border border-(--color-line) bg-(--color-card-bg) px-3 text-xs text-(--color-ink-soft)">
        <span className="h-1.5 w-1.5 flex-none rounded-full bg-(--color-copper)" />
        <span>
          <strong className="font-semibold text-(--color-ink)">
            {todayCount}
          </strong>{' '}
          hoy
        </span>
        <span className="h-3.5 w-px flex-none bg-(--color-line)" />
        <span>
          <strong className="font-semibold text-(--color-ink)">
            {weekCount}
          </strong>{' '}
          esta semana
        </span>
      </div>
      <button
        type="button"
        onClick={onCreateTask}
        className="btn btn-secondary"
      >
        <Plus size={15} /> Nueva tarea
      </button>
      <button type="button" onClick={onCreate} className="btn btn-copper">
        <Plus size={15} /> Nuevo evento
      </button>
    </div>
  )
}
