'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, X } from 'lucide-react'
import { TagPill } from '@/components/ui/tag-pill'
import { useConfirm } from '@/components/ui/use-confirm'
import type { ActionResult, AssignableRole } from '@/features/usuarios/types'
import type { Profile } from '@/types/database'

/** Color de respaldo para un rol aditivo sin color propio. */
const NEUTRAL = '#64748b'

/**
 * Los roles de una persona: el **rol base** (uno de los de sistema) y los
 * **roles aditivos** como píldoras, el mismo patrón que las etiquetas de
 * leads.
 *
 * Las tres reglas de la base que esta interfaz anticipa en vez de descubrir:
 *
 * ① **El rol base se elige solo entre los de sistema.** Mientras
 *    `profiles.role` siga siendo el enum, un rol aditivo no puede ser
 *    primario, así que ni aparece en el selector.
 * ② **Cambiar el rol base REEMPLAZA al anterior**, no se acumula. La
 *    confirmación dice con qué queda la persona después, porque la versión
 *    ingenua de esto —acumular— dejaba a un admin degradado a asesor
 *    conservando sus permisos.
 * ③ **Solo se ofrecen los roles que uno domina** (§4.5). Los demás aparecen
 *    deshabilitados con el motivo, no ocultos.
 */
export function UserRolesEditor({
  user,
  roles,
  assignedRoleIds,
  isSelf,
  canManageRoles,
  permissionAdminCount,
  onGrant,
  onRevoke,
}: {
  user: Profile
  roles: AssignableRole[]
  assignedRoleIds: string[]
  isSelf: boolean
  /** El usuario posee `rbac.user_role.write`. */
  canManageRoles: boolean
  permissionAdminCount: number
  onGrant: (userId: string, roleId: string) => Promise<ActionResult>
  onRevoke: (userId: string, roleId: string) => Promise<ActionResult>
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const systemRoles = roles
    .filter((r) => r.isSystem)
    .sort((a, b) => a.sortOrder - b.sortOrder)
  const base = systemRoles.find((r) => r.key === user.role) ?? null

  const additive = roles.filter((r) => !r.isSystem)
  const assigned = additive.filter((r) => assignedRoleIds.includes(r.id))
  const available = additive.filter(
    (r) => !assignedRoleIds.includes(r.id) && r.isDominated,
  )

  // El motivo por el que el selector de rol base está cerrado, o null.
  //
  // ⚠ La tercera condición es MÁS ESTRICTA QUE LA BASE, a propósito.
  // `rbac_grant_role()` exige dominancia sobre el rol que se OTORGA, pero no
  // sobre el que la persona tiene puesto, así que un admin podría degradar a
  // un dueño (otorgarle "Asesor" domina, y el rol actual no se mira). El
  // `set_user_role()` que esta pantalla reemplaza sí lo impedía con un candado
  // explícito ("Un admin no puede asignar ni quitar el rol owner"). Hasta que
  // la regla esté en la RPC, la interfaz no ofrece esa operación — pero no la
  // impide: quien llame la RPC directamente pasa igual. Está reportado.
  const baseReason = !canManageRoles
    ? 'Necesitás el permiso "Asignar roles" (rbac.user_role.write).'
    : isSelf
      ? 'No podés cambiar tu propio rol base.'
      : base != null && !base.isDominated
        ? `No podés cambiarle el rol base: su rol actual ("${base.name}") incluye permisos que vos no tenés.`
        : null

  async function run(fn: () => Promise<ActionResult>) {
    setBusy(true)
    setError(null)
    const res = await fn()
    setBusy(false)
    if (res.error) {
      return setError(res.error)
    }
    router.refresh()
  }

  async function changeBase(roleId: string) {
    const next = systemRoles.find((r) => r.id === roleId)
    if (!next || next.id === base?.id) {
      return
    }

    const keeps =
      assigned.length > 0
        ? ` Conserva sus roles adicionales: ${assigned.map((r) => r.name).join(', ')}.`
        : ' No tiene roles adicionales.'

    const ok = await confirm(
      `El rol base de ${user.full_name} pasa de "${base?.name ?? user.role}" a "${next.name}". El rol base REEMPLAZA al anterior: la persona queda exactamente con los permisos de "${next.name}"${keeps}`,
      { title: 'Cambiar rol base', confirmLabel: 'Cambiar' },
    )
    if (!ok) {
      return
    }
    await run(() => onGrant(user.id, next.id))
  }

  async function add(roleId: string) {
    if (!roleId) {
      return
    }
    await run(() => onGrant(user.id, roleId))
  }

  async function remove(role: AssignableRole) {
    // El invariante anti-bloqueo (§9.1) valida el RESULTADO al COMMIT, así que
    // acá solo se puede anticipar la forma de la operación que lo dispara.
    const lockout =
      permissionAdminCount <= 1
        ? ' Hoy hay una sola persona capaz de administrar permisos: si este rol es lo que se lo da, la base va a rechazar la operación entera.'
        : ''

    const ok = await confirm(
      `Se le quita el rol "${role.name}" a ${user.full_name}.${lockout}`,
      { title: 'Quitar rol', confirmLabel: 'Quitar' },
    )
    if (!ok) {
      return
    }
    await run(() => onRevoke(user.id, role.id))
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {dialog}

      <select
        value={base?.id ?? ''}
        disabled={baseReason != null || busy}
        onChange={(e) => changeBase(e.target.value)}
        {...(baseReason != null ? { title: baseReason } : {})}
        aria-label={`Rol base de ${user.full_name}`}
        className="select w-auto py-1.5 text-sm disabled:opacity-60"
      >
        {base == null && <option value="">Sin rol base</option>}
        {systemRoles.map((r) => (
          <option
            key={r.id}
            value={r.id}
            disabled={!r.isDominated && r.id !== base?.id}
          >
            {r.name}
            {!r.isDominated && r.id !== base?.id ? ' — no podés otorgarlo' : ''}
          </option>
        ))}
      </select>

      {assigned.map((role) => (
        <TagPill
          key={role.id}
          tag={{ name: role.name, color: role.color ?? NEUTRAL }}
          className="inline-flex items-center gap-1 py-0.5 pr-1 pl-2"
        >
          {canManageRoles && role.isDominated && (
            <button
              type="button"
              onClick={() => remove(role)}
              disabled={busy}
              aria-label={`Quitar el rol ${role.name}`}
              title={`Quitar el rol ${role.name}`}
              className="rounded-full p-0.5 hover:bg-black/10"
            >
              <X size={11} />
            </button>
          )}
        </TagPill>
      ))}

      {canManageRoles && available.length > 0 && (
        <select
          value=""
          disabled={busy}
          onChange={(e) => add(e.target.value)}
          aria-label={`Añadir un rol a ${user.full_name}`}
          className="select w-auto py-1.5 text-sm"
        >
          <option value="">+ Rol adicional…</option>
          {available.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      )}

      {busy && (
        <Loader2 size={14} className="animate-spin text-(--color-ink-faint)" />
      )}

      {error && (
        <p
          role="alert"
          className="w-full text-right text-xs text-(--color-rust)"
        >
          {error}
        </p>
      )}
    </div>
  )
}
