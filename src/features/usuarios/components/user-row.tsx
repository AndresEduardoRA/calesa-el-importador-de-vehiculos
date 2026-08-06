'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Ban, ShieldCheck } from 'lucide-react'
import { initials } from '@/lib/utils'
import type { Profile } from '@/types/database'
import { useConfirm, usePrompt } from '@/components/ui/use-confirm'
import { UserRolesEditor } from '@/features/usuarios/components/user-roles-editor'
import type { ActionResult, AssignableRole } from '@/features/usuarios/types'

/**
 * Una fila del equipo: identidad, sus roles y el bloqueo.
 *
 * Los roles ya no son un `<select>` de tres opciones fijas: son el rol base
 * (de sistema) más las píldoras de los roles aditivos, y viven en
 * `UserRolesEditor`. Esta fila no decide nada de permisos — recibe
 * `canManageRoles` / `canBlock` ya resueltos por la página.
 */
export function UserRow({
  user,
  currentUserId,
  canBlock,
  canManageRoles,
  roles,
  assignedRoleIds,
  permissionAdminCount,
  onGrantRole,
  onRevokeRole,
  onSetBlocked,
}: {
  user: Profile
  currentUserId: string
  /** Puede bloquear/desbloquear a esta persona. */
  canBlock: boolean
  /** Posee `rbac.user_role.write`. */
  canManageRoles: boolean
  roles: AssignableRole[]
  assignedRoleIds: string[]
  permissionAdminCount: number
  onGrantRole: (userId: string, roleId: string) => Promise<ActionResult>
  onRevokeRole: (userId: string, roleId: string) => Promise<ActionResult>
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

      <div className="flex flex-wrap items-center justify-end gap-2">
        <UserRolesEditor
          user={user}
          roles={roles}
          assignedRoleIds={assignedRoleIds}
          isSelf={isSelf}
          canManageRoles={canManageRoles}
          permissionAdminCount={permissionAdminCount}
          onGrant={onGrantRole}
          onRevoke={onRevokeRole}
        />

        {canBlock && !isSelf && (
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
