'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Plus, X } from 'lucide-react'
import { TagPill } from '@/components/ui/tag-pill'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  RoleFormModal,
  type RoleFormSubmit,
} from '@/features/configuracion/components/roles/role-form-modal'
import type { EquipoActionResult } from '@/features/configuracion/actions/equipo-actions'
import type { RoleActionResult } from '@/features/configuracion/actions/role-actions'
import type { AssignableRole } from '@/features/configuracion/queries/equipo'
import type { Profile } from '@/types/database'

/** Sin catálogo de permisos: el alta desde acá siempre nace sin ninguno. */
const NO_PERMISSIONS: ReadonlySet<string> = new Set()

/** Color de respaldo para un rol aditivo sin color propio. */
const NEUTRAL = '#64748b'

/**
 * Los roles de una persona: el **rol base** (uno de los de sistema) y los
 * **roles aditivos** como píldoras, el mismo patrón que las etiquetas de
 * leads. Port de `usuarios/components/user-roles-editor.tsx` — misma lógica,
 * contenedor vertical para el drawer en vez de una fila horizontal.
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
export function RoleEditor({
  user,
  roles,
  assignedRoleIds,
  isSelf,
  canManageRoles,
  canCreateRoles,
  permissionAdminCount,
  onGrant,
  onRevoke,
  onCreateRole,
}: {
  user: Profile
  roles: AssignableRole[]
  assignedRoleIds: string[]
  isSelf: boolean
  /** El usuario posee `rbac.user_role.write`. */
  canManageRoles: boolean
  /** El usuario posee `rbac.role.write` — puede crear un rol aditivo nuevo. */
  canCreateRoles: boolean
  permissionAdminCount: number
  onGrant: (userId: string, roleId: string) => Promise<EquipoActionResult>
  onRevoke: (userId: string, roleId: string) => Promise<EquipoActionResult>
  onCreateRole: (input: RoleFormSubmit) => Promise<RoleActionResult>
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)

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
  // La tercera condición es la MISMA que aplica la base desde
  // `20260806270000`: `rbac_grant_role()` exige dominancia sobre el rol que se
  // otorga **y** sobre el que la persona tiene puesto. Cuando esta pantalla se
  // escribió, esa segunda mitad no existía todavía y el chequeo de acá era más
  // estricto que el servidor — un admin podía degradar a un dueño llamando la
  // RPC directamente. Hoy los dos lados dicen lo mismo, y este sigue existiendo
  // por el motivo de siempre: explicar antes en vez de dejar fallar después.
  const baseReason = !canManageRoles
    ? 'Necesitás el permiso "Asignar roles" (rbac.user_role.write).'
    : isSelf
      ? 'No podés cambiar tu propio rol base.'
      : base != null && !base.isDominated
        ? `No podés cambiarle el rol base: su rol actual ("${base.name}") incluye permisos que vos no tenés.`
        : null

  // Por qué "+ Rol nuevo…" está deshabilitado, o null. Solo se ofrece dentro
  // de `canManageRoles` (sin eso ya no se ve ninguna edición de roles
  // adicionales): lo que falta acá es la otra mitad, crear el rol en sí.
  const createReason = !canCreateRoles
    ? 'Necesitás el permiso "Crear y editar roles" (rbac.role.write).'
    : null

  async function run(fn: () => Promise<EquipoActionResult>) {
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

  // El `onSubmit` de RoleFormModal. No delega en `run()`: si la CREACIÓN sale
  // bien pero el otorgamiento posterior falla, el rol ya existe en el
  // catálogo y no hay que devolver un error que deje el formulario abierto
  // —un reintento repetiría la `key` y chocaría con un duplicado, tapando el
  // motivo real—. El modal cierra igual (la creación fue real) y el aviso de
  // que no quedó asignada sale por el error de esta tarjeta, no por el del
  // formulario.
  async function createAndAssignRole(
    input: RoleFormSubmit,
  ): Promise<RoleActionResult> {
    setBusy(true)
    setError(null)
    const created = await onCreateRole(input)
    if (created.error) {
      setBusy(false)
      return created
    }
    if (created.roleId) {
      const granted = await onGrant(user.id, created.roleId)
      if (granted.error) {
        setError(
          `Se creó el rol "${input.name}", pero no se pudo asignar a ${user.full_name}: ${granted.error} Podés asignarlo manualmente con "+ Rol adicional".`,
        )
      }
    }
    setBusy(false)
    router.refresh()
    return created
  }

  return (
    <div className="space-y-3">
      {dialog}

      <div className="card p-4">
        <p className="kicker mb-2">Rol base</p>
        <select
          value={base?.id ?? ''}
          disabled={baseReason != null || busy}
          onChange={(e) => changeBase(e.target.value)}
          {...(baseReason != null ? { title: baseReason } : {})}
          aria-label={`Rol base de ${user.full_name}`}
          className="select w-full py-1.5 text-sm disabled:opacity-60"
        >
          {base == null && <option value="">Sin rol base</option>}
          {systemRoles.map((r) => (
            <option
              key={r.id}
              value={r.id}
              disabled={!r.isDominated && r.id !== base?.id}
            >
              {r.name}
              {!r.isDominated && r.id !== base?.id
                ? ' — no podés otorgarlo'
                : ''}
            </option>
          ))}
        </select>
        <p className="mt-1.5 text-xs text-(--color-ink-faint)">
          {baseReason ?? 'El rol base reemplaza al anterior.'}
        </p>
      </div>

      <div className="card p-4">
        <p className="kicker mb-2">Roles adicionales</p>
        <div className="flex flex-wrap items-center gap-1.5">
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
              className="select w-auto py-1 text-xs"
            >
              <option value="">+ Rol adicional…</option>
              {available.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          )}

          {canManageRoles && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              disabled={createReason != null || busy}
              {...(createReason != null ? { title: createReason } : {})}
              className="btn btn-ghost btn-sm disabled:opacity-40"
            >
              <Plus size={12} /> Rol nuevo…
            </button>
          )}

          {assigned.length === 0 &&
            !(canManageRoles && available.length > 0) &&
            !(canManageRoles && createReason == null) && (
              <span className="text-xs text-(--color-ink-faint)">
                Sin roles adicionales.
              </span>
            )}
        </div>
        <p className="mt-1.5 text-xs text-(--color-ink-faint)">
          Se suman al rol base. No le quitan nada.
        </p>
      </div>

      {createOpen && (
        <RoleFormModal
          open
          onClose={() => setCreateOpen(false)}
          role={null}
          roles={[]}
          permissions={[]}
          myPermissionKeys={NO_PERMISSIONS}
          canWrite={canCreateRoles}
          onSubmit={createAndAssignRole}
        />
      )}

      <div className="flex items-center justify-end gap-2">
        {busy && (
          <Loader2
            size={14}
            className="animate-spin text-(--color-ink-faint)"
          />
        )}
      </div>

      {error && (
        <p role="alert" className="text-xs text-(--color-rust)">
          {error}
        </p>
      )}
    </div>
  )
}
