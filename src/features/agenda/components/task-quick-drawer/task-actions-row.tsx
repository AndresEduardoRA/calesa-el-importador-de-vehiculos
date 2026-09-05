'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Check, Pencil, RotateCcw } from 'lucide-react'
import { cn } from '@/lib/utils'
import { resolveTaskStatusActions } from '@/features/agenda/lib/task-permissions'
import type { ActionResult } from '@/features/agenda/types'
import type { FollowUpStatus } from '@/types/database'

const STATUS_ICON: Record<FollowUpStatus, typeof Check> = {
  completed: Check,
  cancelled: RotateCcw,
  pending: RotateCcw,
}

/**
 * Footer en modo vista: una acción primaria a ancho completo
 * (`resolveTaskStatusActions`) + "Editar" opcional. Sin kebab — a
 * diferencia de `EventActionsRow`, esta pantalla no ofrece cancelar/
 * duplicar/eliminar una tarea (fuera de alcance). Gate de permisos visible
 * (`canManageTask`, calculado por quien la usa) — deshabilitado con motivo,
 * nunca oculto sin explicar.
 */
export function TaskActionsRow({
  id,
  status,
  onStatus,
  onEdit,
  canManage = true,
  disabledReason,
}: {
  id: string
  status: FollowUpStatus
  onStatus: (id: string, status: FollowUpStatus) => Promise<ActionResult>
  /** undefined ⇒ no se ofrece editar. */
  onEdit?: () => void
  canManage?: boolean
  disabledReason?: string
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(fn: () => Promise<ActionResult>) {
    setBusy(true)
    setError(null)
    const res = await fn()
    setBusy(false)
    if (res.error) {
      setError(res.error)
      return
    }
    router.refresh()
  }

  const disabled = busy || !canManage
  const title = !canManage ? disabledReason : undefined
  const action = resolveTaskStatusActions(status)
  const ActionIcon = STATUS_ICON[action.target]

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => run(() => onStatus(id, action.target))}
          disabled={disabled}
          title={title}
          className={cn(
            'btn flex-1',
            action.target === 'completed' ? 'btn-copper' : 'btn-secondary',
          )}
        >
          <ActionIcon size={14} /> {action.label}
        </button>

        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            disabled={disabled}
            title={title}
            className="btn btn-secondary"
          >
            <Pencil size={14} /> Editar
          </button>
        )}
      </div>

      {!canManage && disabledReason && (
        <p className="text-sm text-(--color-ink-faint)">{disabledReason}</p>
      )}
      {error && <p className="text-sm text-(--color-rust)">{error}</p>}
    </div>
  )
}
