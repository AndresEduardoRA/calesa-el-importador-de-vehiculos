'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Check, Pencil, RotateCcw, Trash2, X } from 'lucide-react'
import { resolveStatusActions } from '@/features/agenda/lib/event-permissions'
import type { ActionResult } from '@/features/agenda/types'
import type { FollowUpStatus } from '@/types/database'

const STATUS_ICON: Record<FollowUpStatus, typeof Check> = {
  completed: Check,
  cancelled: X,
  pending: RotateCcw,
}

const VARIANT_CLASS = {
  primary: 'btn btn-copper btn-sm',
  secondary: 'btn btn-ghost btn-sm',
  destructive: 'btn btn-ghost btn-sm text-(--color-rust)',
} as const

/**
 * Reemplaza a `EventActions`: además de completar/cancelar/reabrir, agrega
 * Editar/Eliminar y el gate de permisos visible. Un solo `busy`/`error`
 * compartido para todos los botones — mismo contrato que `EventActions` ya
 * tenía (el error no se autodescarta, queda hasta el próximo intento).
 */
export function EventActionsRow({
  id,
  status,
  onStatus,
  onEdit,
  onDelete,
  canManage = true,
  disabledReason,
}: {
  id: string
  status: FollowUpStatus
  onStatus: (id: string, status: FollowUpStatus) => Promise<ActionResult>
  /** undefined ⇒ no se ofrece editar (p. ej. drawer de solo estado en /dashboard). */
  onEdit?: () => void
  /** Ya viene envuelto con confirmación + cierre del drawer por quien la pasa. */
  onDelete?: () => Promise<ActionResult>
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

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {resolveStatusActions(status).map((action) => {
          const Icon = STATUS_ICON[action.target]
          return (
            <button
              key={action.target}
              type="button"
              onClick={() => run(() => onStatus(id, action.target))}
              disabled={disabled}
              title={title}
              className={VARIANT_CLASS[action.variant]}
            >
              <Icon size={14} /> {action.label}
            </button>
          )
        })}
        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            disabled={disabled}
            title={title}
            className={VARIANT_CLASS.secondary}
          >
            <Pencil size={14} /> Editar
          </button>
        )}
        {onDelete && (
          <button
            type="button"
            onClick={() => run(onDelete)}
            disabled={disabled}
            title={title}
            className={VARIANT_CLASS.destructive}
          >
            <Trash2 size={14} /> Eliminar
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
