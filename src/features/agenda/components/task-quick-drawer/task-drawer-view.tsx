import { boliviaDateKey } from '@/lib/dates'
import {
  formatClockTime,
  formatDayTitle,
} from '@/features/agenda/lib/calendar-grid'
import type { Task } from '@/types/database'

const SECTION_LABEL_CLASS =
  'text-xs uppercase tracking-wide text-(--color-ink-faint)'

/**
 * Exactamente los campos que este drawer y sus hijos tocan (acá,
 * `canManageTask`, `resolveTaskVisualStatus`, y `editInitial` en
 * `TaskQuickDrawer`) — no `AgendaTask`/`Task` completo. `due_at` admite
 * `null` (una tarea nacida en el chat puede no tener vencimiento; acá se
 * muestra "Sin vencimiento"), a diferencia de `AgendaTask` que lo fuerza
 * no-nulo — invariante válida solo para lo que lista `/agenda`. Permite que
 * un caller con una ficha más angosta (la de `chat`, sin `created_at`/
 * `updated_at`/`deleted_at`) pase su objeto tal cual. `AgendaTask` sigue
 * siendo asignable (superconjunto con `due_at: string`), así que
 * `AgendaCalendarScreen` no cambia.
 */
export type TaskQuickDrawerTask = Pick<
  Task,
  'id' | 'title' | 'description' | 'status' | 'assignee_id' | 'created_by'
> & {
  due_at: string | null
}

/**
 * Detalle de solo lectura de una tarea. El badge de estado NO va acá —
 * vive en el header del drawer (`headerExtra` en `TaskQuickDrawer`), mismo
 * criterio que `EventDrawerView`. "Creado por" se omite cuando coincide con
 * el responsable (mismo patrón de fila omitida que "Responsable" en
 * `EventDrawerView`) — evita "Responsable: Juan · Creado por: Juan"
 * redundante en el caso común de "Solo yo".
 */
export function TaskDrawerView({
  task,
  assigneeName,
  creatorName,
  conversationId,
}: {
  task: TaskQuickDrawerTask
  /** null si el responsable no está en `people` (no debe imprimir "undefined"). */
  assigneeName: string | null
  creatorName: string | null
  /** id de la conversación de origen — solo tareas nacidas en un chat. */
  conversationId: string | null
}) {
  const dateKey = task.due_at != null ? boliviaDateKey(task.due_at) : null
  const showCreator =
    creatorName != null && task.created_by !== task.assignee_id

  return (
    <div className="space-y-5">
      <div className="overflow-hidden rounded-xl border border-(--color-line)">
        <div className="border-b border-(--color-line) bg-(--color-paper-soft) p-3.5">
          <p className={`mb-1.5 ${SECTION_LABEL_CLASS}`}>Vence</p>
          {task.due_at != null && dateKey != null ? (
            <>
              <p className="font-mono text-lg font-medium tracking-tight text-(--color-ink)">
                {formatClockTime(task.due_at)}
              </p>
              <p className="mt-0.5 text-sm text-(--color-ink-faint)">
                {formatDayTitle(dateKey)}
              </p>
            </>
          ) : (
            <p className="text-sm text-(--color-ink-faint)">Sin vencimiento.</p>
          )}
        </div>
        <div className="divide-y divide-(--color-line)">
          <div className="grid grid-cols-[88px_1fr] gap-2 p-3">
            <span className="text-sm text-(--color-ink-faint)">
              Responsable
            </span>
            <span className="text-sm">{assigneeName ?? 'Desconocido'}</span>
          </div>
          {showCreator && (
            <div className="grid grid-cols-[88px_1fr] gap-2 p-3">
              <span className="text-sm text-(--color-ink-faint)">
                Creado por
              </span>
              <span className="text-sm">{creatorName}</span>
            </div>
          )}
        </div>
      </div>

      <div>
        <p className={`mb-1.5 ${SECTION_LABEL_CLASS}`}>Notas</p>
        <p className="text-sm whitespace-pre-wrap text-(--color-ink-soft)">
          {task.description ?? 'Sin descripción.'}
        </p>
      </div>

      {conversationId && (
        <a
          href={`/chat?c=${conversationId}`}
          className="text-sm font-medium text-(--color-copper-dark) hover:underline"
        >
          Volver a la conversación →
        </a>
      )}
    </div>
  )
}
