'use client'

import { Pencil, Trash2, Lock } from 'lucide-react'
import { RoleBadge } from '@/components/ui/ui'
import { cn } from '@/lib/utils'
import {
  roleDeleteDisabledReason,
  roleEditDisabledReason,
} from '@/features/configuracion/lib/role-guards'
import type { RoleAdminRow } from '@/features/configuracion/queries/roles'

/**
 * La lista de roles. Solo presentación: seleccionar una fila es lo que decide
 * qué rol edita la matriz de la derecha.
 *
 * **Los roles que no se dominan se muestran deshabilitados, no ocultos**:
 * esconderlos haría creer que no existen, y el contador de usuarios de la
 * pantalla dejaría de cuadrar. De los roles de sistema solo se puede cambiar
 * lo cosmético (nombre visible, color, orden); la clave y el borrado están
 * cerrados en la base y acá se muestran como tales, con el motivo.
 */
export function RoleList({
  roles,
  selectedId,
  onSelect,
  onEdit,
  onDelete,
  canWrite,
}: {
  roles: RoleAdminRow[]
  selectedId: string | null
  onSelect: (roleId: string) => void
  onEdit: (role: RoleAdminRow) => void
  onDelete: (role: RoleAdminRow) => void
  canWrite: boolean
}) {
  return (
    <ul className="space-y-2">
      {roles.map((role) => {
        const editReason = roleEditDisabledReason(role, canWrite)
        const deleteReason = roleDeleteDisabledReason(role, canWrite)
        const selected = role.id === selectedId

        return (
          <li key={role.id}>
            <div
              className={cn(
                'card flex flex-wrap items-center gap-3 p-3 transition-colors',
                selected
                  ? 'border-(--color-copper) bg-(--color-copper)/5'
                  : 'hover:border-(--color-line-strong)',
              )}
            >
              <button
                type="button"
                onClick={() => onSelect(role.id)}
                aria-pressed={selected}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
              >
                <RoleBadge role={role} />
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-medium">{role.name}</span>
                    {role.isSystem && (
                      <span className="badge text-(--color-ink-faint)">
                        Sistema
                      </span>
                    )}
                    {!role.isDominated && (
                      <span
                        title="Incluye permisos que vos no tenés: solo se puede ver."
                        className="badge flex items-center gap-1 text-(--color-ink-faint)"
                      >
                        <Lock size={11} /> Solo lectura
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-(--color-ink-faint)">
                    <code>{role.key}</code> · {role.permissionKeys.length}{' '}
                    permiso(s) · {role.userCount} usuario(s)
                  </span>
                </span>
              </button>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onEdit(role)}
                  disabled={editReason != null}
                  {...(editReason != null ? { title: editReason } : {})}
                  className="btn btn-ghost btn-sm disabled:opacity-40"
                >
                  <Pencil size={14} />
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(role)}
                  disabled={deleteReason != null}
                  {...(deleteReason != null ? { title: deleteReason } : {})}
                  className="btn btn-ghost btn-sm text-(--color-rust) disabled:opacity-40"
                >
                  <Trash2 size={14} />
                  Borrar
                </button>
              </div>

              {deleteReason != null && role.isSystem && (
                <p className="w-full text-xs text-(--color-ink-faint)">
                  {deleteReason}
                </p>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
