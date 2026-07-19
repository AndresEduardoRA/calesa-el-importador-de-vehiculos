'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Ban, ShieldCheck } from 'lucide-react'
import { initials } from '@/lib/utils'
import type { Profile, UserRole } from '@/types/database'
import { useConfirm, usePrompt } from '@/components/ui/use-confirm'
import type { ActionResult } from '@/features/usuarios/types'

export function UserRow({
  user,
  currentUserId,
  canManage,
  onSetRole,
  onSetBlocked,
}: {
  user: Profile
  currentUserId: string
  canManage: boolean
  onSetRole: (id: string, role: UserRole) => Promise<ActionResult>
  onSetBlocked: (
    id: string,
    blocked: boolean,
    reason: string | null,
  ) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isSelf = user.id === currentUserId
  const { confirm, dialog: confirmDialog } = useConfirm()
  const { promptText, dialog: promptDialog } = usePrompt()

  async function changeRole(role: UserRole) {
    setBusy(true)
    setError(null)
    const res = await onSetRole(user.id, role)
    setBusy(false)
    if (res.error) {
      return setError(res.error)
    }
    router.refresh()
  }

  async function toggleBlock() {
    const blocking = !user.is_blocked
    let reason: string | null = null
    if (blocking) {
      reason = await promptText('Motivo del bloqueo (opcional):')
    } else if (!(await confirm('¿Desbloquear a este usuario?'))) {
      return
    }
    setBusy(true)
    setError(null)
    const res = await onSetBlocked(user.id, blocking, reason)
    setBusy(false)
    if (res.error) {
      return setError(res.error)
    }
    router.refresh()
  }

  return (
    <div className="card flex flex-wrap items-center justify-between gap-4 p-4">
      {confirmDialog}
      {promptDialog}
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--color-surface-2)] text-sm font-semibold text-[var(--color-ink-soft)]">
          {initials(user.full_name)}
        </div>
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-medium">
            {user.full_name}
            {isSelf && (
              <span className="text-xs text-[var(--color-ink-faint)]">
                (tú)
              </span>
            )}
            {user.is_blocked && (
              <span
                className="badge border-transparent"
                style={{
                  background: 'var(--color-rust-soft)',
                  color: 'var(--color-rust)',
                }}
              >
                Bloqueado
              </span>
            )}
          </p>
          <p className="truncate text-sm text-[var(--color-ink-faint)]">
            {user.email}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <select
          value={user.role}
          disabled={!canManage || busy || isSelf}
          onChange={(e) => changeRole(e.target.value as UserRole)}
          className="select w-auto py-1.5 text-sm disabled:opacity-60"
        >
          <option value="advisor">Asesor</option>
          <option value="admin">Admin</option>
          <option value="owner">Dueño</option>
        </select>

        {canManage && !isSelf && (
          <button
            onClick={toggleBlock}
            disabled={busy}
            className={`btn btn-ghost btn-sm ${
              user.is_blocked
                ? 'text-[var(--color-pine)]'
                : 'text-[var(--color-rust)]'
            }`}
          >
            {busy ? (
              <Loader2 size={14} className="animate-spin" />
            ) : user.is_blocked ? (
              <ShieldCheck size={14} />
            ) : (
              <Ban size={14} />
            )}
            {user.is_blocked ? 'Desbloquear' : 'Bloquear'}
          </button>
        )}
      </div>

      {error && (
        <p className="w-full text-right text-xs text-[var(--color-rust)]">
          {error}
        </p>
      )}
    </div>
  )
}
