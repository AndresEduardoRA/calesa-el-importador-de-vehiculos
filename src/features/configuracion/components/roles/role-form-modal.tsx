'use client'

import { useState } from 'react'
import { Loader2, Copy } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { Field } from '@/components/ui/ui'
import { ColorPicker, TAG_PRESET_COLORS } from '@/components/ui/color-picker'
import { Switch } from '@/components/ui/switch'
import { PermissionMatrix, type PermissionFilter } from './permission-matrix'
import {
  permissionDisabledReason,
  ROLE_KEY_IMMUTABLE_REASON,
} from '@/features/configuracion/lib/role-guards'
import { roleKeyFromName } from '@/features/configuracion/lib/roles-ui'
import type {
  PermissionCatalogEntry,
  RoleAdminRow,
} from '@/features/configuracion/queries/roles'

export interface RoleFormSubmit {
  key: string
  name: string
  description: string | null
  color: string | null
  sortOrder: number
  permissionKeys: string[]
}

const SYSTEM_COLOR_REASON =
  'Los tres roles de sistema usan los tokens de color de la app, que tienen variante clara y oscura. Su insignia ignora el color guardado, así que no se ofrece.'

/**
 * Alta y edición de un rol.
 *
 * **Alta**: metadatos + la matriz completa, para poder partir de una
 * plantilla. **Edición**: solo metadatos — los permisos de un rol que ya
 * existe se editan en la matriz de la pantalla, con guardado explícito.
 *
 * La `key` se sugiere desde el nombre y solo se puede escribir al crear: es lo
 * que empareja la cookie de perspectiva con el rol, y cambiarla después
 * dejaría esas cookies apuntando a un rol inexistente.
 */
export function RoleFormModal({
  open,
  onClose,
  role,
  roles,
  permissions,
  myPermissionKeys,
  canWrite,
  onSubmit,
}: {
  open: boolean
  onClose: () => void
  /** `null` ⇒ alta. Un rol ⇒ edición de sus metadatos. */
  role: RoleAdminRow | null
  /** El catálogo entero: alimenta el selector de plantilla. */
  roles: RoleAdminRow[]
  permissions: PermissionCatalogEntry[]
  myPermissionKeys: ReadonlySet<string>
  canWrite: boolean
  onSubmit: (input: RoleFormSubmit) => Promise<{ ok?: boolean; error?: string }>
}) {
  const editing = role != null

  const [filter, setFilter] = useState<PermissionFilter>('all')
  const [name, setName] = useState(role?.name ?? '')
  const [key, setKey] = useState(role?.key ?? '')
  const [keyTouched, setKeyTouched] = useState(editing)
  const [description, setDescription] = useState(role?.description ?? '')
  const [useColor, setUseColor] = useState(role?.color != null)
  const [color, setColor] = useState(role?.color ?? TAG_PRESET_COLORS[0] ?? '')
  const [sortOrder, setSortOrder] = useState(String(role?.sortOrder ?? 40))
  const [templateId, setTemplateId] = useState('')
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const template = roles.find((r) => r.id === templateId) ?? null
  const templates = roles.filter((r) => r.isDominated)

  function changeName(next: string) {
    setName(next)
    if (!keyTouched) {
      setKey(roleKeyFromName(next))
    }
  }

  /**
   * Partir de una plantilla **copia** el conjunto en este momento. No crea
   * ningún vínculo: si mañana cambian los permisos del rol base, este rol no
   * los hereda. El texto de abajo lo dice en la pantalla, porque es la clase
   * de suposición que se descubre tarde.
   */
  function applyTemplate(nextId: string) {
    setTemplateId(nextId)
    const source = roles.find((r) => r.id === nextId)
    setChecked(new Set(source?.permissionKeys ?? []))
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

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const res = await onSubmit({
      key: key.trim(),
      name: name.trim(),
      description: description.trim() === '' ? null : description.trim(),
      color: useColor ? color : null,
      sortOrder: Number(sortOrder) || 0,
      permissionKeys: [...checked],
    })
    setBusy(false)
    if (res.error) {
      return setError(res.error)
    }
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? `Editar "${role.name}"` : 'Nuevo rol'}
      size={editing ? 'lg' : 'xl'}
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre visible *">
            <input
              value={name}
              onChange={(e) => changeName(e.target.value)}
              required
              autoFocus
              className="input"
              placeholder="Asesor de logística"
            />
          </Field>

          <Field
            label="Clave"
            hint={
              editing
                ? ROLE_KEY_IMMUTABLE_REASON
                : 'Estable y única. No se puede cambiar después de crear el rol.'
            }
          >
            <input
              value={key}
              onChange={(e) => {
                setKeyTouched(true)
                setKey(roleKeyFromName(e.target.value))
              }}
              required
              disabled={editing}
              {...(editing ? { title: ROLE_KEY_IMMUTABLE_REASON } : {})}
              className="input font-mono text-sm disabled:opacity-60"
              placeholder="asesor_de_logistica"
            />
          </Field>

          <Field label="Descripción">
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="input"
              placeholder="Qué hace esta persona."
            />
          </Field>

          <Field
            label="Orden"
            hint="Mayor orden = más arriba en la lista y en la insignia."
          >
            <input
              type="number"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              className="input"
            />
          </Field>
        </div>

        <Field
          label="Color de la insignia"
          {...(role?.isSystem ? { hint: SYSTEM_COLOR_REASON } : {})}
        >
          <div className="space-y-2">
            <Switch
              checked={useColor}
              onChange={setUseColor}
              disabled={role?.isSystem === true}
              size="sm"
              label="Usar un color propio"
            />
            {useColor && !role?.isSystem && (
              <ColorPicker value={color} onChange={setColor} size="sm" />
            )}
          </div>
        </Field>

        {!editing && (
          <>
            <Field
              label="Basado en"
              hint="Opcional: parte de los permisos de un rol que ya existe y ajustá lo que haga falta."
            >
              <select
                value={templateId}
                onChange={(e) => applyTemplate(e.target.value)}
                className="select"
              >
                <option value="">Sin plantilla (empezar vacío)</option>
                {templates.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.permissionKeys.length} permisos)
                  </option>
                ))}
              </select>
            </Field>

            {template && (
              <p className="flex items-start gap-2 rounded border border-(--color-line) bg-(--color-surface-2) px-3 py-2 text-xs text-(--color-ink-soft)">
                <Copy size={14} className="mt-0.5 shrink-0" />
                <span>
                  Se copiaron los {template.permissionKeys.length} permisos de{' '}
                  <strong>{template.name}</strong> tal como están ahora.{' '}
                  <strong>Es una copia, no una herencia</strong>: si más
                  adelante cambian los permisos de {template.name}, este rol no
                  los hereda ni queda vinculado a él.
                </span>
              </p>
            )}

            <div>
              <p className="kicker mb-2">Permisos del rol nuevo</p>
              <PermissionMatrix
                filter={filter}
                onFilterChange={setFilter}
                permissions={permissions}
                checked={checked}
                changed={new Set()}
                onToggle={toggle}
                disabledReasonFor={(permissionKey) =>
                  permissionDisabledReason({
                    permissionKey,
                    role: null,
                    canWrite,
                    myPermissionKeys,
                  })
                }
              />
            </div>
          </>
        )}

        {error && (
          <p className="text-sm text-(--color-rust)" role="alert">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost btn-sm"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy || name.trim() === '' || key.trim() === ''}
            className="btn btn-copper btn-sm"
          >
            {busy && <Loader2 size={14} className="animate-spin" />}
            {editing ? 'Guardar' : 'Crear rol'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
