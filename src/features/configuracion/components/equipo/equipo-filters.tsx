'use client'

import { ListSearch } from '@/components/ui/list-search'
import { cn } from '@/lib/utils'
import type {
  EquipoFilterCounts,
  EquipoFilterValue,
} from '@/features/configuracion/lib/equipo-filters'
import type { AssignableRole } from '@/features/configuracion/queries/equipo'

export function EquipoFilters({
  search,
  onSearchChange,
  filter,
  onFilterChange,
  systemRoles,
  counts,
}: {
  search: string
  onSearchChange: (value: string) => void
  filter: EquipoFilterValue
  onFilterChange: (value: EquipoFilterValue) => void
  /** Roles de sistema, ya ordenados por `sortOrder`. */
  systemRoles: AssignableRole[]
  counts: EquipoFilterCounts
}) {
  const pills: { value: EquipoFilterValue; label: string; count: number }[] = [
    { value: 'all', label: 'Todos', count: counts.all },
    ...systemRoles.map((r) => ({
      value: r.key as EquipoFilterValue,
      label: r.name,
      count: counts.byRole[r.key] ?? 0,
    })),
    { value: 'blocked', label: 'Bloqueados', count: counts.blocked },
  ]

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <div className="w-full sm:max-w-xs">
        <ListSearch
          value={search}
          onChange={onSearchChange}
          placeholder="Buscar por nombre o correo…"
        />
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {pills.map((p) => (
          <button
            key={p.value}
            type="button"
            onClick={() => onFilterChange(p.value)}
            aria-pressed={filter === p.value}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12.5px] font-medium transition-colors',
              filter === p.value
                ? 'border-(--color-copper) bg-(--color-copper-soft) text-(--color-copper-ink)'
                : 'border-(--color-line) text-(--color-ink-soft) hover:border-(--color-line-strong)',
            )}
          >
            {p.label}
            <span className="rounded-full bg-(--color-surface-3) px-1.5 text-[11px] text-(--color-ink-faint)">
              {p.count}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
