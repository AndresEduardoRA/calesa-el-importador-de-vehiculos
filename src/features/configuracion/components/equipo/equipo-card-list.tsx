'use client'

import { RoleBadge } from '@/components/ui/ui'
import { cn, initials } from '@/lib/utils'
import { ROLE_CAN_COPY } from '@/features/configuracion/lib/equipo-can-copy'
import type { AssignableRole } from '@/features/configuracion/queries/equipo'
import type { Profile } from '@/types/database'

/**
 * Tarjetas mobile. El prototipo solo mostraba leads + "último acceso" en el
 * pie de cada tarjeta; como "último acceso" no tiene fuente real (§ver
 * queries/equipo.ts), se rellena ese espacio con el mismo resumen "Puede"
 * corto que ya muestra la columna homónima del desktop.
 */
export function EquipoCardList({
  rows,
  roles,
  currentUserId,
  leadCounts,
  onRowClick,
}: {
  rows: Profile[]
  roles: AssignableRole[]
  currentUserId: string
  leadCounts: Record<string, number>
  onRowClick: (userId: string) => void
}) {
  return (
    <div className="space-y-2.5">
      {rows.map((u) => {
        const base = roles.find((r) => r.isSystem && r.key === u.role)
        const isSelf = u.id === currentUserId
        return (
          <button
            key={u.id}
            type="button"
            onClick={() => onRowClick(u.id)}
            className={cn(
              'card block w-full p-3.5 text-left',
              u.is_blocked && 'opacity-65',
            )}
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-(--color-surface-2) text-sm font-semibold text-(--color-ink-soft)">
                {initials(u.full_name)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 truncate font-medium">
                  {u.full_name}
                  {isSelf && (
                    <span className="text-xs text-(--color-ink-faint)">
                      (tú)
                    </span>
                  )}
                </p>
                <p className="truncate text-[12.5px] text-(--color-ink-faint)">
                  {u.email}
                </p>
              </div>
              {base && <RoleBadge role={base} />}
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-(--color-line) pt-2.5 text-xs">
              <span className="text-(--color-ink-faint)">
                <span className="font-mono text-(--color-ink)">
                  {leadCounts[u.id] ?? 0}
                </span>{' '}
                leads
              </span>
              {u.is_blocked && (
                <span className="badge badge-rust">Bloqueado</span>
              )}
              <span className="truncate text-(--color-ink-soft)">
                {ROLE_CAN_COPY[u.role]?.short}
              </span>
            </div>
          </button>
        )
      })}
    </div>
  )
}
