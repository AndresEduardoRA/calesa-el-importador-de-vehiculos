'use client'

import { useMemo, useState } from 'react'
import { ListSearch } from '@/components/ui/list-search'
import { SimplePagination } from '@/components/ui/simple-pagination'
import { cn } from '@/lib/utils'
import type { CatalogCategory } from '@/types/database'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'
import { QuoteCatalogCard } from './quote-catalog-card'

const PAGE_SIZE = 8

/**
 * Catálogo China navegable, fundido en la tab (antes vivía en un modal aparte).
 * Client-side: el catálogo es pequeño y ya llega completo. Pills de categoría +
 * buscador integrado + paginación. Seleccionar vincula; tocar la card abre el
 * detalle.
 */
export function CatalogPickerList({
  vehicles,
  categories,
  selectedId,
  onSelect,
  onOpenDetail,
}: {
  vehicles: CatalogVehicleCard[]
  categories: CatalogCategory[]
  selectedId: string | undefined
  onSelect: (vehicle: CatalogVehicleCard) => void
  onOpenDetail: (vehicle: CatalogVehicleCard) => void
}) {
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? '')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)

  const nq = q.trim().toLowerCase()
  const searching = nq.length > 0

  const items = useMemo(
    () =>
      vehicles
        .filter((v) =>
          searching
            ? v.description.toLowerCase().includes(nq) ||
              (v.model ?? '').toLowerCase().includes(nq)
            : v.category_id === categoryId,
        )
        .sort(
          (a, b) =>
            a.sort_order - b.sort_order ||
            a.description.localeCompare(b.description),
        ),
    [vehicles, searching, nq, categoryId],
  )

  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pageItems = items.slice(
    (safePage - 1) * PAGE_SIZE,
    (safePage - 1) * PAGE_SIZE + PAGE_SIZE,
  )

  return (
    <div className="space-y-3">
      <ListSearch
        value={q}
        onChange={(v) => {
          setQ(v)
          setPage(1)
        }}
        placeholder="Buscar en el catálogo…"
      />

      {categories.length > 0 && (
        <div
          className={cn('flex flex-wrap gap-1.5', searching && 'opacity-50')}
        >
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              disabled={searching}
              onClick={() => {
                setCategoryId(c.id)
                setPage(1)
              }}
              className={cn(
                'rounded-full border px-3 py-1 text-sm transition-colors',
                c.id === categoryId && !searching
                  ? 'border-(--color-copper) bg-(--color-copper) text-white'
                  : 'border-(--color-line) hover:border-(--color-copper)/60',
              )}
            >
              {c.name}
            </button>
          ))}
        </div>
      )}

      {pageItems.length === 0 ? (
        <p className="py-10 text-center text-sm text-(--color-ink-faint)">
          {searching
            ? 'Sin coincidencias en el catálogo.'
            : 'Sin vehículos en esta categoría.'}
        </p>
      ) : (
        <div className="space-y-2.5">
          {pageItems.map((v) => (
            <QuoteCatalogCard
              key={v.id}
              vehicle={v}
              isSelected={v.id === selectedId}
              onSelect={() => onSelect(v)}
              onOpenDetail={() => onOpenDetail(v)}
            />
          ))}
        </div>
      )}

      <SimplePagination
        page={safePage}
        totalPages={totalPages}
        onChange={setPage}
      />
    </div>
  )
}
