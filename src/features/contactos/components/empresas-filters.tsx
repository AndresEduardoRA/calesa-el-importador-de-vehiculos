'use client'

import { ListSearch } from '@/components/ui/list-search'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { categoryColor } from '@/features/contactos/lib/category-colors'
import type {
  EmpresaFilterCounts,
  VisibilityFilterValue,
} from '@/features/contactos/lib/contactos-filters'
import type { ContactCategory } from '@/types/database'

const VISIBILITY_SEGMENTS: { value: VisibilityFilterValue; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'shared', label: 'Compartidos' },
  { value: 'private', label: 'Privados' },
]

export function EmpresasFilters({
  search,
  onSearchChange,
  visibility,
  onVisibilityChange,
  categorias,
  selectedCategoryIds,
  onToggleCategory,
  counts,
}: {
  search: string
  onSearchChange: (value: string) => void
  visibility: VisibilityFilterValue
  onVisibilityChange: (value: VisibilityFilterValue) => void
  categorias: ContactCategory[]
  selectedCategoryIds: ReadonlySet<string>
  onToggleCategory: (categoryId: string) => void
  counts: EmpresaFilterCounts
}) {
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <div className="w-full sm:max-w-xs">
        <ListSearch
          value={search}
          onChange={onSearchChange}
          placeholder="Buscar por nombre, ciudad o país…"
        />
      </div>
      <SegmentedControl
        options={VISIBILITY_SEGMENTS}
        value={visibility}
        onChange={(v) => onVisibilityChange(v as VisibilityFilterValue)}
        size="sm"
        ariaLabel="Filtrar por visibilidad"
      />
      <div className="flex w-full flex-wrap items-center gap-1.5">
        {categorias.map((cat) => {
          const active = selectedCategoryIds.has(cat.id)
          const color = categoryColor(cat.name)
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onToggleCategory(cat.id)}
              aria-pressed={active}
              className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12.5px] font-medium transition-colors"
              style={
                active
                  ? {
                      borderColor: color,
                      background: `${color}20`,
                      color,
                    }
                  : {
                      borderColor: 'var(--color-line)',
                      color: 'var(--color-ink-soft)',
                    }
              }
            >
              {cat.name}
              <span className="rounded-full bg-(--color-surface-3) px-1.5 text-[11px] text-(--color-ink-faint)">
                {counts.byCategory[cat.id] ?? 0}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
