'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { ListSearch } from '@/components/ui/list-search'
import { SimplePagination } from '@/components/ui/simple-pagination'
import { QuotePickerListShell } from '@/features/cotizaciones/components/quote-picker-list-shell'
import { cn } from '@/lib/utils'
import {
  fetchCatalogVehicles,
  CATALOG_VEHICLES_PAGE_SIZE,
} from '@/features/cotizaciones/china/queries/catalog-vehicles.client'
import type { CatalogCategory } from '@/types/database'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'
import { QuoteCatalogCard } from './quote-catalog-card'

/**
 * Catálogo China navegable, fundido en la tab del drawer. Búsqueda, filtro por
 * categoría, orden y paginación son **server-side** (`fetchCatalogVehicles`, 10
 * por página) — mismo patrón que `VehiclePickerList` (USA) y `QuoteClientTab`:
 * en vez de traer la tabla completa, pide la página que corresponde en cada
 * cambio. Las pills viven en el header fijo de la card y la paginación en el
 * footer; solo las filas scrollean.
 *
 * Buscar atraviesa todas las categorías (por eso las pills se desactivan
 * mientras hay término). Seleccionar vincula; tocar la card abre el detalle.
 */
export function CatalogPickerList({
  categories,
  selectedId,
  onSelect,
  onOpenDetail,
  refreshToken = 0,
}: {
  categories: CatalogCategory[]
  selectedId: string | undefined
  onSelect: (vehicle: CatalogVehicleCard) => void
  onOpenDetail: (vehicle: CatalogVehicleCard) => void
  /** Se incrementa desde fuera para volver a pedir la página (tras crear/editar). */
  refreshToken?: number
}) {
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? '')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)

  const [rows, setRows] = useState<CatalogVehicleCard[]>([])
  const [total, setTotal] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState(false)

  const searching = q.trim().length > 0

  useEffect(() => {
    let active = true
    fetchCatalogVehicles({
      q,
      ...(searching ? {} : { categoryId }),
      page,
    })
      .then((res) => {
        if (!active) {
          return
        }
        setRows(res.rows)
        setTotal(res.total)
        setError(false)
        setLoaded(true)
      })
      .catch(() => {
        if (active) {
          setError(true)
          setLoaded(true)
        }
      })
    return () => {
      active = false
    }
  }, [q, searching, categoryId, page, refreshToken])

  const totalPages = Math.max(1, Math.ceil(total / CATALOG_VEHICLES_PAGE_SIZE))

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="shrink-0">
        <ListSearch
          value={q}
          onChange={(v) => {
            setQ(v)
            setPage(1)
          }}
          placeholder="Buscar en el catálogo…"
        />
      </div>

      <QuotePickerListShell
        {...(categories.length > 0
          ? {
              header: (
                <div
                  className={cn(
                    'flex flex-wrap gap-1.5',
                    searching && 'opacity-50',
                  )}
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
              ),
            }
          : {})}
        footer={
          <SimplePagination
            page={page}
            totalPages={totalPages}
            onChange={setPage}
          />
        }
      >
        {!loaded ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-(--color-ink-soft)">
            <Loader2 size={15} className="animate-spin" /> Cargando…
          </div>
        ) : error ? (
          <p className="py-10 text-center text-sm text-(--color-rust)">
            No se pudo cargar el catálogo.
          </p>
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-(--color-ink-faint)">
            {searching
              ? 'Sin coincidencias en el catálogo.'
              : 'Sin vehículos en esta categoría.'}
          </p>
        ) : (
          <div className="space-y-2.5">
            {rows.map((v) => (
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
      </QuotePickerListShell>
    </div>
  )
}
