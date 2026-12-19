import type { FollowUpStatus, Task } from '@/types/database'

/**
 * `overdue` NO es una columna de BD ni un valor de `follow_up_status` —
 * `tasks.status` sigue siendo solo pending/completed/cancelled. Es un
 * estado 100% derivado en el cliente contra un reloj vivo (ver
 * `resolveTaskVisualStatus`/`@/features/agenda/hooks/use-now`): una tarea
 * pendiente cuyo `due_at` ya pasó. Es el único estado realmente de alerta de
 * esta feature — .claude/rules/ui.md: rojo = negativo o alerta, y "vencida y sin
 * hacer" es exactamente eso, a diferencia de `cancelled` (una cancelación es
 * una decisión normal, nunca rojo — ver `event-status.ts`).
 */
export type TaskVisualStatus = 'overdue' | FollowUpStatus

export interface TaskStatusTreatment {
  label: string
  bg: string
  fg: string
  dot: string
  dotOpacity: number
}

/**
 * Tratamiento visual único por estado visual de tarea — hermano de
 * `EVENT_STATUS_TREATMENT`, no una extensión de él: una tarea no tiene
 * `visibility` ni destinatarios, pero sí este cuarto estado que un evento
 * nunca tiene. `pending`/`completed`/`cancelled` reusan el mismo criterio de
 * color que sus pares de evento (neutral/pine/gris atenuado) a propósito —
 * es la misma semántica de estado, solo que vive en un archivo aparte para
 * no acoplar el dominio de tareas al de eventos.
 */
export const TASK_STATUS_TREATMENT: Record<
  TaskVisualStatus,
  TaskStatusTreatment
> = {
  overdue: {
    label: 'Vencida',
    bg: 'var(--color-rust-soft)',
    fg: 'var(--color-rust-ink)',
    dot: 'var(--color-rust)',
    dotOpacity: 1,
  },
  pending: {
    label: 'Pendiente',
    bg: 'var(--color-surface-3)',
    fg: 'var(--color-ink-soft)',
    dot: 'var(--color-ink-faint)',
    dotOpacity: 1,
  },
  completed: {
    label: 'Hecha',
    bg: 'var(--color-pine-soft)',
    fg: 'var(--color-pine-ink)',
    dot: 'var(--color-pine)',
    dotOpacity: 1,
  },
  cancelled: {
    label: 'Cancelada',
    bg: 'var(--color-surface-3)',
    fg: 'var(--color-ink-faint)',
    dot: 'var(--color-ink-faint)',
    dotOpacity: 0.5,
  },
}

/** Orden canónico — vencida primero, es el estado que más importa que se vea. */
export const TASK_STATUS_ORDER: TaskVisualStatus[] = [
  'overdue',
  'pending',
  'completed',
  'cancelled',
]

/**
 * pending + `due_at` ya pasado (contra `nowISO`, un reloj vivo — ver
 * `useNow`) → vencida. Comparación por instante (`Date.getTime()`), no por
 * string: `due_at`/`nowISO` no garantizan el mismo formato exacto de ISO.
 * completed/cancelled NUNCA se muestran como vencidas aunque su fecha haya
 * pasado — vencido describe una tarea sin hacer, no una fecha pasada en sí.
 */
export function resolveTaskVisualStatus(
  task: Pick<Task, 'status' | 'due_at'>,
  nowISO: string,
): TaskVisualStatus {
  if (
    task.status === 'pending' &&
    task.due_at != null &&
    new Date(task.due_at).getTime() < new Date(nowISO).getTime()
  ) {
    return 'overdue'
  }
  return task.status
}

/**
 * Opacidad de un chip de Mes en un día de arrastre — mismo criterio que
 * `eventChipDimOpacity`: `cancelled` ya llega atenuado por sus propios
 * tokens, sumarle la atenuación del arrastre lo deja ilegible.
 */
export function taskChipDimOpacity(
  status: TaskVisualStatus,
  dim: boolean,
): number {
  if (!dim) {
    return 1
  }
  return status === 'cancelled' ? 1 : 0.6
}
