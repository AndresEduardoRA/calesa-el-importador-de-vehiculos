'use client'

import { ChevronRight } from 'lucide-react'
import { DataTable, type Column } from '@/components/ui/table'
import { RoleBadge } from '@/components/ui/ui'
import { initials } from '@/lib/utils'
import { ROLE_CAN_COPY } from '@/features/configuracion/lib/equipo-can-copy'
import type { AssignableRole } from '@/features/configuracion/queries/equipo'
import type { Profile } from '@/types/database'

function PersonaCell({ user, isSelf }: { user: Profile; isSelf: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-(--color-surface-2) text-xs font-semibold text-(--color-ink-soft)">
        {initials(user.full_name)}
      </div>
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 truncate font-medium">
          {user.full_name}
          {isSelf && (
            <span className="text-xs text-(--color-ink-faint)">(tú)</span>
          )}
          {user.is_blocked && (
            <span className="badge badge-rust">Bloqueado</span>
          )}
        </p>
        <p className="truncate text-[12.5px] text-(--color-ink-faint)">
          {user.email}
        </p>
      </div>
    </div>
  )
}

function RolCell({
  user,
  roles,
  assignedRoleIds,
}: {
  user: Profile
  roles: AssignableRole[]
  assignedRoleIds: string[]
}) {
  const base = roles.find((r) => r.isSystem && r.key === user.role)
  const additive = roles.filter(
    (r) => !r.isSystem && assignedRoleIds.includes(r.id),
  )
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {base && <RoleBadge role={base} />}
      {additive.map((r) => (
        <span
          key={r.id}
          className="rounded-full border border-(--color-line) px-2 py-0.5 text-[11px] text-(--color-ink-soft)"
        >
          + {r.name}
        </span>
      ))}
    </div>
  )
}

export function EquipoTable({
  rows,
  roles,
  assignments,
  leadCounts,
  currentUserId,
  onRowClick,
}: {
  rows: Profile[]
  roles: AssignableRole[]
  assignments: Record<string, string[]>
  leadCounts: Record<string, number>
  currentUserId: string
  onRowClick: (userId: string) => void
}) {
  const columns: Column<Profile>[] = [
    {
      key: 'persona',
      header: 'Persona',
      cell: (u) => <PersonaCell user={u} isSelf={u.id === currentUserId} />,
    },
    {
      key: 'rol',
      header: 'Rol',
      cell: (u) => (
        <RolCell
          user={u}
          roles={roles}
          assignedRoleIds={assignments[u.id] ?? []}
        />
      ),
    },
    {
      key: 'puede',
      header: 'Puede',
      cell: (u) => (
        <span className="block max-w-[230px] text-[12.5px] text-(--color-ink-soft)">
          {ROLE_CAN_COPY[u.role]?.short}
        </span>
      ),
    },
    {
      key: 'cartera',
      header: 'Cartera',
      headClassName: 'text-right',
      className: 'text-right',
      cell: (u) => (
        <span className="font-mono text-[13px]">{leadCounts[u.id] ?? 0}</span>
      ),
    },
    {
      key: 'chevron',
      header: <span className="sr-only">Abrir</span>,
      className: 'w-8 text-right',
      cell: () => (
        <ChevronRight size={16} className="text-(--color-ink-faint)" />
      ),
    },
  ]

  return (
    <div className="overflow-hidden rounded-2xl border border-(--color-line)">
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(u) => u.id}
        onRowClick={(u) => onRowClick(u.id)}
        rowClassName={(u) => (u.is_blocked ? 'opacity-65' : undefined)}
      />
    </div>
  )
}
