'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Loader2, Plus, ShieldCheck } from 'lucide-react'
import { Card, EmptyState, RoleBadge } from '@/components/ui/ui'
import { useConfirm } from '@/components/ui/use-confirm'
import { RoleList } from './role-list'
import { RoleFormModal, type RoleFormSubmit } from './role-form-modal'
import { PermissionMatrix, type PermissionFilter } from './permission-matrix'
import { RoleFlowsBlock } from './role-flows-block'
import { describeRoleInFlows } from '@/features/configuracion/lib/role-flows'
import {
  lastHolderKeys,
  lockoutWarning,
  permissionDisabledReason,
  ROLE_WRITE_KEY,
  USER_ROLE_WRITE_KEY,
} from '@/features/configuracion/lib/role-guards'
import type {
  RolesAdminData,
  RoleAdminRow,
} from '@/features/configuracion/queries/roles'
import type { RoleActionResult } from '@/features/configuracion/actions/role-actions'

/**
 * Padre dueño del estado de la pantalla de roles: qué rol está seleccionado,
 * qué permisos tiene marcados sin guardar y qué modal está abierto. Los hijos
 * (`RoleList`, `PermissionMatrix`, `RoleFormModal`) son de presentación.
 * Mismo reparto que `oportunidades/pipeline-config`.
 *
 * **Guardado explícito, nunca optimista.** Un cambio de permisos no puede
 * aplicarse por un clic accidental: la matriz acumula, el contador dice cuántos
 * cambios hay pendientes y "Guardar" es el único que escribe.
 */
export function RolesAdmin({
  data,
  canWrite,
  onCreate,
  onUpdate,
  onDelete,
  onSetPermissions,
}: {
  data: RolesAdminData
  /** El usuario posee `rbac.role.write`. Sin esto todo es de solo lectura. */
  canWrite: boolean
  onCreate: (input: RoleFormSubmit) => Promise<RoleActionResult>
  onUpdate: (input: {
    roleId: string
    name: string
    description: string | null
    color: string | null
    sortOrder: number
  }) => Promise<RoleActionResult>
  onDelete: (roleId: string) => Promise<RoleActionResult>
  onSetPermissions: (
    roleId: string,
    permissionKeys: string[],
  ) => Promise<RoleActionResult>
}) {
  const router = useRouter()
  const { confirm, dialog: confirmDialog } = useConfirm()

  const { roles, permissions, myPermissionKeys, permissionAdminCount, flows } =
    data
  const mine = new Set(myPermissionKeys)
  const permissionNames = Object.fromEntries(
    permissions.map((p) => [p.key, p.name]),
  )
  const roleNames = Object.fromEntries(roles.map((r) => [r.id, r.name]))

  const [selectedId, setSelectedId] = useState<string | null>(
    roles[0]?.id ?? null,
  )
  const [form, setForm] = useState<
    { mode: 'create' } | { mode: 'edit'; role: RoleAdminRow } | null
  >(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<PermissionFilter>('all')

  const selected = roles.find((r) => r.id === selectedId) ?? null

  // Los permisos marcados salen del servidor y se re-sincronizan solos cuando
  // cambia el rol elegido o cuando el guardado devuelve datos nuevos (el
  // patrón de "ajustar estado durante el render" que ya usa `SearchCombobox`).
  const signature = `${selected?.id ?? ''}:${selected?.permissionKeys.join(',') ?? ''}`
  const [syncedFrom, setSyncedFrom] = useState(signature)
  const [checked, setChecked] = useState<ReadonlySet<string>>(
    () => new Set(selected?.permissionKeys ?? []),
  )
  if (signature !== syncedFrom) {
    setSyncedFrom(signature)
    setChecked(new Set(selected?.permissionKeys ?? []))
  }

  const saved = new Set(selected?.permissionKeys ?? [])
  const added = [...checked].filter((k) => !saved.has(k)).sort()
  const removed = [...saved].filter((k) => !checked.has(k)).sort()
  const changed = new Set([...added, ...removed])
  // El guardián, espejado: la clave protegida que sólo tiene este rol no se puede apagar.
  const lastHolderOf = selected
    ? lastHolderKeys({ role: selected, roles, permissionNames })
    : new Map<string, string>()
  const warning = lockoutWarning({
    removedKeys: removed,
    permissionAdminCount,
  })

  // Saltar desde una celda del bloque «Flujos» a la fila de la clave: se vuelve
  // a «Todas» (la fila podría estar filtrada), se abre su módulo y se la resalta.
  function jumpToPermission(permissionKey: string) {
    setFilter('all')
    setTimeout(() => {
      const row = document.getElementById(`perm-${permissionKey}`)
      row?.closest('details')?.setAttribute('open', '')
      row?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      row?.animate(
        [
          { outline: '2px solid var(--color-copper)' },
          { outline: '2px solid transparent' },
        ],
        { duration: 1600 },
      )
    }, 0)
  }

  function toggle(permissionKey: string, next: boolean) {
    setChecked((prev) => {
      const copy = new Set(prev)
      if (next) {
        copy.add(permissionKey)
      } else {
        copy.delete(permissionKey)
      }
      return copy
    })
  }

  async function run(fn: () => Promise<RoleActionResult>) {
    setBusy(true)
    setError(null)
    const res = await fn()
    setBusy(false)
    if (res.error) {
      setError(res.error)
      return false
    }
    router.refresh()
    return true
  }

  async function save() {
    if (!selected || changed.size === 0) {
      return
    }

    // §9.3: fricción de dos pasos al quitar una clave de administración. No es
    // seguridad —el invariante de la base lo es— pero es la operación que deja
    // a alguien afuera del sistema, y no debería salir de un clic distraído.
    const removesAdminKey = removed.some(
      (k) => k === ROLE_WRITE_KEY || k === USER_ROLE_WRITE_KEY,
    )
    if (removesAdminKey) {
      const ok = await confirm(
        `Vas a quitarle a "${selected.name}" ${removed.join(', ')}. Quien tenga este rol dejará de poder administrar permisos. ¿Seguir?`,
        { title: 'Quitar permisos de administración', confirmLabel: 'Quitar' },
      )
      if (!ok) {
        return
      }
    }

    await run(() => onSetPermissions(selected.id, [...checked]))
  }

  async function remove(role: RoleAdminRow) {
    const ok = await confirm(
      `Se va a borrar el rol "${role.name}" y su conjunto de permisos. Esta acción no se puede deshacer.`,
      { title: 'Borrar rol', confirmLabel: 'Borrar' },
    )
    if (!ok) {
      return
    }
    const done = await run(() => onDelete(role.id))
    if (done && selectedId === role.id) {
      setSelectedId(null)
    }
  }

  return (
    <div className="space-y-6">
      {confirmDialog}

      {permissionAdminCount <= 1 && (
        <Card className="flex items-start gap-3 border-(--color-rust) p-4">
          <AlertTriangle
            size={18}
            className="mt-0.5 shrink-0 text-(--color-rust)"
          />
          <div className="text-sm">
            <p className="font-medium">
              {permissionAdminCount === 1
                ? 'Solo una persona puede administrar permisos.'
                : 'Nadie puede administrar permisos.'}
            </p>
            <p className="mt-1 text-(--color-ink-soft)">
              Administrar permisos requiere tener <code>rbac.role.write</code> y{' '}
              <code>rbac.user_role.write</code>, y no estar bloqueado. Si esa
              persona pierde el acceso, recuperarlo exige intervención directa
              en la base de datos. Conviene que haya al menos dos.
            </p>
          </div>
        </Card>
      )}

      {error && (
        <p
          role="alert"
          className="rounded border border-(--color-rust) px-3 py-2 text-sm text-(--color-rust)"
        >
          {error}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="kicker">Roles</h2>
            <button
              type="button"
              onClick={() => setForm({ mode: 'create' })}
              disabled={!canWrite}
              {...(canWrite
                ? {}
                : {
                    title:
                      'Necesitás el permiso "Crear y editar roles" (rbac.role.write).',
                  })}
              className="btn btn-secondary btn-sm disabled:opacity-40"
            >
              <Plus size={14} /> Nuevo rol
            </button>
          </div>

          <RoleList
            roles={roles}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onEdit={(role) => setForm({ mode: 'edit', role })}
            onDelete={remove}
            canWrite={canWrite}
          />
        </section>

        <section className="space-y-3">
          <h2 className="kicker">Permisos del rol</h2>

          {!selected ? (
            <EmptyState
              icon={<ShieldCheck size={28} />}
              title="Elegí un rol"
              description="La matriz muestra el catálogo de permisos agrupado por módulo, con un interruptor por rol."
            />
          ) : (
            <Card className="space-y-4 p-5">
              <div className="flex flex-wrap items-center gap-3">
                <RoleBadge role={selected} />
                <span className="min-w-0">
                  <span className="block font-medium">{selected.name}</span>
                  {selected.description && (
                    <span className="block text-xs text-(--color-ink-soft)">
                      {selected.description}
                    </span>
                  )}
                </span>
                <span className="ml-auto text-xs text-(--color-ink-faint)">
                  {changed.size > 0
                    ? `${changed.size} cambio(s) sin guardar`
                    : 'Sin cambios pendientes'}
                </span>
              </div>

              <RoleFlowsBlock
                description={describeRoleInFlows({
                  role: {
                    id: selected.id,
                    key: selected.key,
                    name: selected.name,
                    isSystem: selected.isSystem,
                    permissionKeys: selected.permissionKeys,
                  },
                  data: flows,
                  roleNames,
                  permissionNames,
                })}
                roleName={selected.name}
                hasUnsavedChanges={changed.size > 0}
                onJumpToPermission={jumpToPermission}
              />

              <PermissionMatrix
                filter={filter}
                onFilterChange={setFilter}
                permissions={permissions}
                checked={checked}
                changed={changed}
                onToggle={toggle}
                disabledReasonFor={(permissionKey) =>
                  permissionDisabledReason({
                    permissionKey,
                    role: selected,
                    canWrite,
                    myPermissionKeys: mine,
                    lastHolderOf,
                  })
                }
              />

              {warning && (
                <p className="flex items-start gap-2 rounded border border-(--color-rust) px-3 py-2 text-xs text-(--color-rust)">
                  <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                  {warning}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setChecked(new Set(selected.permissionKeys))}
                  disabled={changed.size === 0 || busy}
                  className="btn btn-ghost btn-sm disabled:opacity-40"
                >
                  Descartar
                </button>
                <button
                  type="button"
                  onClick={save}
                  disabled={changed.size === 0 || busy}
                  className="btn btn-copper btn-sm disabled:opacity-40"
                >
                  {busy && <Loader2 size={14} className="animate-spin" />}
                  Guardar cambios
                  {changed.size > 0 && ` (${changed.size})`}
                </button>
              </div>
            </Card>
          )}
        </section>
      </div>

      {form && (
        <RoleFormModal
          key={form.mode === 'edit' ? form.role.id : 'new'}
          open
          onClose={() => setForm(null)}
          role={form.mode === 'edit' ? form.role : null}
          roles={roles}
          permissions={permissions}
          myPermissionKeys={mine}
          canWrite={canWrite}
          onSubmit={async (input) => {
            const res =
              form.mode === 'edit'
                ? await onUpdate({
                    roleId: form.role.id,
                    name: input.name,
                    description: input.description,
                    color: input.color,
                    sortOrder: input.sortOrder,
                  })
                : await onCreate(input)
            if (!res.error) {
              router.refresh()
              if (res.roleId) {
                setSelectedId(res.roleId)
              }
            }
            return res
          }}
        />
      )}
    </div>
  )
}
