'use client'

import { useState } from 'react'
import { ChevronLeft, ChevronRight, ImageOff, Search } from 'lucide-react'
import { cn, fmtUsd } from '@/lib/utils'
import { Modal } from '@/components/ui/modal'
import type { CatalogCategory, CatalogVehicle } from '@/types/database'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'

// ─────────────────────────────────────────────────────────────────────────────
// Modal examinar catálogo (categoría → ítem)
// ─────────────────────────────────────────────────────────────────────────────

export function CatalogPickerModal({
  open,
  onClose,
  categories,
  vehicles,
  onPick,
}: {
  open: boolean
  onClose: () => void
  categories: CatalogCategory[]
  vehicles: CatalogVehicleCard[]
  onPick: (v: CatalogVehicle) => void
}) {
  const PAGE_SIZE = 8
  const [categoryId, setCategoryId] = useState<string>(categories[0]?.id ?? '')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)

  const q = query.trim().toLowerCase()
  const searching = q.length > 0

  // Con búsqueda: filtra en todo el catálogo. Sin búsqueda: por categoría.
  const items = vehicles
    .filter((v) =>
      searching
        ? v.description.toLowerCase().includes(q) ||
          (v.model ?? '').toLowerCase().includes(q)
        : v.category_id === categoryId,
    )
    .sort(
      (a, b) =>
        a.sort_order - b.sort_order ||
        a.description.localeCompare(b.description),
    )

  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages - 1)
  const pageItems = items.slice(
    safePage * PAGE_SIZE,
    safePage * PAGE_SIZE + PAGE_SIZE,
  )

  return (
    <Modal open={open} onClose={onClose} title="Examinar catálogo" size="lg">
      <div className="space-y-3">
        <div className="relative">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-(--color-ink-faint)"
          />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setPage(0)
            }}
            placeholder="Buscar en todo el catálogo…"
            className="input w-full pl-9 text-sm"
          />
        </div>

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
                setPage(0)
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
          {categories.length === 0 && (
            <p className="text-sm text-(--color-ink-faint)">
              No hay categorías activas.
            </p>
          )}
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          {pageItems.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => onPick(v)}
              className="flex flex-col gap-2 rounded-lg border border-(--color-line) p-2.5 text-left transition-colors hover:border-(--color-copper) hover:bg-(--color-surface-2)"
            >
              {v.images[0]?.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={v.images[0].url}
                  alt={v.description}
                  className="aspect-video w-full rounded-lg border border-(--color-line) object-cover"
                />
              ) : (
                <div className="flex aspect-video w-full items-center justify-center gap-2 rounded-lg bg-(--color-surface-3) text-(--color-ink-faint)">
                  <ImageOff size={18} />
                  <span className="text-xs">Sin imagen</span>
                </div>
              )}
              <span className="flex w-full items-center justify-between gap-3">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">
                    {v.description}
                  </span>
                  {v.condition && (
                    <span className="text-xs text-(--color-ink-faint)">
                      {v.condition === 'new' ? 'Nuevo' : 'Usado'}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-sm text-(--color-ink-soft)">
                  {v.purchase_price_china != null
                    ? fmtUsd(v.purchase_price_china)
                    : '—'}
                </span>
              </span>
            </button>
          ))}
          {items.length === 0 && categories.length > 0 && (
            <p className="text-sm text-(--color-ink-faint)">
              {searching
                ? 'Sin coincidencias en el catálogo.'
                : 'Sin vehículos en esta categoría.'}
            </p>
          )}
        </div>

        {/* Paginación */}
        {items.length > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-(--color-line) pt-3">
            <span className="text-xs text-(--color-ink-faint)">
              {safePage * PAGE_SIZE + 1}–
              {Math.min(safePage * PAGE_SIZE + PAGE_SIZE, items.length)} de{' '}
              {items.length}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                disabled={safePage === 0}
                className="btn btn-ghost btn-sm disabled:opacity-40"
              >
                <ChevronLeft size={14} /> Anterior
              </button>
              <span className="px-1 text-xs text-(--color-ink-soft)">
                {safePage + 1}/{totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                disabled={safePage >= totalPages - 1}
                className="btn btn-ghost btn-sm disabled:opacity-40"
              >
                Siguiente <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}
