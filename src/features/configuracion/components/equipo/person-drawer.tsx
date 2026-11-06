'use client'

import { useState } from 'react'
import { Loader2, Ban, ShieldCheck } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { Field } from '@/components/ui/ui'
import { useConfirm, usePrompt } from '@/components/ui/use-confirm'
import { RoleEditor } from './role-editor'
import { PublicProfileCard } from './public-profile-card'
import type { EquipoActionResult } from '@/features/configuracion/actions/equipo-actions'
import type { PublicProfileInput } from '@/features/configuracion/lib/public-profile'
import type { RoleActionResult } from '@/features/configuracion/actions/role-actions'
import type { RoleFormSubmit } from '@/features/configuracion/components/roles/role-form-modal'
import type { AssignableRole } from '@/features/configuracion/queries/equipo'
import type { Profile } from '@/types/database'

function formatMemberSince(iso: string): string {
  return new Date(iso).toLocaleDateString('es-BO', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

/**
 * Detalle de una persona: roles, cartera y (owner-only) dar de baja /
 * bloqueo. Reemplaza a los controles inline de `usuarios/components/
 * user-row.tsx` y a la mitad de reasignación puntual de
 * `advisor-reassign.tsx` — la mitad "El Importador" vive aparte, en
 * `importer-modal.tsx`, porque es una configuración global, no de esta
 * persona.
 */
export function PersonDrawer({
  user,
  onClose,
  currentUserId,
  canManageRoles,
  canCreateRoles,
  canBlock,
  canManage,
  canManagePublicProfile,
  roles,
  assignments,
  permissionAdminCount,
  leadCounts,
  advisors,
  onGrantRole,
  onRevokeRole,
  onCreateRole,
  onSetBlocked,
  onReassignAdvisor,
  onSetPublicProfile,
  onUpdatePublicProfile,
}: {
  user: Profile | null
  onClose: () => void
  currentUserId: string
  canManageRoles: boolean
  /** El usuario posee `rbac.role.write` — puede crear un rol aditivo nuevo. */
  canCreateRoles: boolean
  /** Puede bloquear/desbloquear a esta persona. */
  canBlock: boolean
  /** Owner-only: habilita la reasignación de leads al dar de baja. */
  canManage: boolean
  /** Puede prender/apagar `is_public_profile` y cargar los datos públicos de
   * esta persona. Misma población que `canBlock` (admin u owner) — nombre
   * propio porque es una capacidad distinta, no un alias. */
  canManagePublicProfile: boolean
  roles: AssignableRole[]
  assignments: Record<string, string[]>
  permissionAdminCount: number
  leadCounts: Record<string, number>
  advisors: Pick<Profile, 'id' | 'full_name'>[]
  onGrantRole: (userId: string, roleId: string) => Promise<EquipoActionResult>
  onRevokeRole: (userId: string, roleId: string) => Promise<EquipoActionResult>
  onCreateRole: (input: RoleFormSubmit) => Promise<RoleActionResult>
  onSetBlocked: (
    id: string,
    blocked: boolean,
    reason: string | null,
  ) => Promise<EquipoActionResult>
  onReassignAdvisor: (
    advisorId: string,
    toAdvisorId: string | null,
  ) => Promise<EquipoActionResult>
  onSetPublicProfile: (
    userId: string,
    isPublic: boolean,
  ) => Promise<EquipoActionResult>
  onUpdatePublicProfile: (
    userId: string,
    input: PublicProfileInput,
  ) => Promise<EquipoActionResult>
}) {
  const { confirm, dialog: confirmDialog } = useConfirm()
  const { promptText, dialog: promptDialog } = usePrompt()
  const [blockBusy, setBlockBusy] = useState(false)
  const [blockError, setBlockError] = useState<string | null>(null)
  // El usuario quedó bloqueado, pero la base no pudo cerrarle las sesiones (set_user_blocked devolvió false).
  const [blockWarning, setBlockWarning] = useState<string | null>(null)
  const [target, setTarget] = useState('')
  const [reassignBusy, setReassignBusy] = useState(false)
  const [reassignMsg, setReassignMsg] = useState<{
    ok?: boolean
    text: string
  } | null>(null)

  const isSelf = user != null && user.id === currentUserId

  async function toggleBlock() {
    if (!user) {
      return
    }
    const blocking = !user.is_blocked
    let reason: string | null = null
    if (blocking) {
      // `null` = canceló: no se bloquea. El motivo sigue siendo opcional («Bloquear sin motivo»).
      const typed = await promptText('Motivo del bloqueo (opcional):', {
        skipLabel: 'Bloquear sin motivo',
      })
      if (typed == null) {
        return
      }
      reason = typed || null
    } else if (!(await confirm('¿Desbloquear a este usuario?'))) {
      return
    }
    setBlockBusy(true)
    setBlockError(null)
    setBlockWarning(null)
    const res = await onSetBlocked(user.id, blocking, reason)
    setBlockBusy(false)
    if (res.error) {
      setBlockError(res.error)
      return
    }
    if (res.warning) {
      setBlockWarning(res.warning)
    }
  }

  async function handleReassign() {
    if (!user) {
      return
    }
    setReassignBusy(true)
    setReassignMsg(null)
    const res = await onReassignAdvisor(user.id, target || null)
    setReassignBusy(false)
    if (res.error) {
      setReassignMsg({ text: res.error })
      return
    }
    setReassignMsg({
      ok: true,
      text: `Reasignados ${res.result?.leads_transferred ?? 0} lead(s) correctamente.`,
    })
    setTarget('')
  }

  return (
    <Drawer
      open={user != null}
      onClose={onClose}
      title={user?.full_name ?? ''}
      size="md"
    >
      {confirmDialog}
      {promptDialog}
      {user && (
        <div className="space-y-4">
          <p className="text-[12.5px] text-(--color-ink-faint)">{user.email}</p>

          <RoleEditor
            user={user}
            roles={roles}
            assignedRoleIds={assignments[user.id] ?? []}
            isSelf={isSelf}
            canManageRoles={canManageRoles}
            canCreateRoles={canCreateRoles}
            permissionAdminCount={permissionAdminCount}
            onGrant={onGrantRole}
            onRevoke={onRevokeRole}
            onCreateRole={onCreateRole}
          />

          <div className="card p-4">
            <p className="kicker mb-3">Cartera</p>
            <div className="flex items-center gap-4">
              <div>
                <p className="font-mono text-[26px] leading-none font-medium">
                  {leadCounts[user.id] ?? 0}
                </p>
                <p className="mt-1 text-xs text-(--color-ink-faint)">
                  leads activos
                </p>
              </div>
              <div className="h-9 w-px bg-(--color-line)" />
              <p className="text-[13px] text-(--color-ink-soft)">
                Miembro desde{' '}
                <strong className="text-(--color-ink)">
                  {formatMemberSince(user.created_at)}
                </strong>
              </p>
            </div>
          </div>

          {canManagePublicProfile && (
            <PublicProfileCard
              user={user}
              onSetPublicProfile={onSetPublicProfile}
              onUpdatePublicProfile={onUpdatePublicProfile}
            />
          )}

          {canBlock && !isSelf && (
            <div className="card space-y-3 border-(--color-rust)/40 p-4">
              <p className="kicker text-(--color-rust)">
                {canManage ? 'Dar de baja' : 'Acceso'}
              </p>

              {canManage && (
                <>
                  <p className="text-xs text-(--color-ink-soft)">
                    Transfiere sus {leadCounts[user.id] ?? 0} leads y revoca el
                    acceso.
                  </p>
                  <Field label="Los leads pasan a">
                    <select
                      className="select"
                      value={target}
                      onChange={(e) => setTarget(e.target.value)}
                    >
                      <option value="">— Usar El Importador —</option>
                      {advisors
                        .filter((a) => a.id !== user.id)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.full_name}
                          </option>
                        ))}
                    </select>
                  </Field>
                  {reassignMsg && (
                    <p
                      className={`text-xs ${reassignMsg.ok ? 'text-(--color-pine)' : 'text-(--color-rust)'}`}
                    >
                      {reassignMsg.text}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={handleReassign}
                    disabled={reassignBusy}
                    className="btn btn-sm"
                    style={{ background: 'var(--color-rust)', color: '#fff' }}
                  >
                    {reassignBusy && (
                      <Loader2 size={13} className="animate-spin" />
                    )}
                    Reasignar y dar de baja
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={toggleBlock}
                disabled={blockBusy}
                className={`btn btn-ghost btn-sm ${
                  user.is_blocked
                    ? 'text-(--color-pine)'
                    : 'text-(--color-rust)'
                }`}
              >
                {blockBusy ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : user.is_blocked ? (
                  <ShieldCheck size={14} />
                ) : (
                  <Ban size={14} />
                )}
                {user.is_blocked ? 'Desbloquear' : 'Bloquear'}
              </button>
              {blockError && (
                <p role="alert" className="text-xs text-(--color-rust)">
                  {blockError}
                </p>
              )}
              {blockWarning && (
                <p
                  role="status"
                  data-testid="bloqueo-sesiones-aviso"
                  className="rounded-md border border-(--color-copper) bg-(--color-copper)/10 p-2 text-xs text-(--color-copper-ink)"
                >
                  {blockWarning}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </Drawer>
  )
}
