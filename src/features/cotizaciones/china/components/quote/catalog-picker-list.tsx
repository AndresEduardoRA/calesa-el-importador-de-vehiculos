'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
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
 * cambio. El buscador vive en `CatalogTab` (prop `q`, controlada); las pills y
 * el ítem vinculado viven en el header fijo de la card y la paginación en el
 * footer, igual que `VehiclePickerList` — solo las filas scrollean.
 *
 * Buscar atraviesa todas las categorías (por eso las pills se desactivan
 * mientras hay término). El vinculado se fija siempre en el header (se
 * excluye de las filas por id) y comparte card con las filas normales
 * (`QuoteCatalogCard`, mismo patrón que `QuoteVehicleCard`).
 */
export function CatalogPickerList({
  categories,
  q,
  selectedVehicle,
  onSelect,
  onOpenDetail,
  onEditSelected,
  onUnlink,
  refreshToken = 0,
}: {
  categories: CatalogCategory[]
  q: string
  selectedVehicle: CatalogVehicleCard | null
  onSelect: (vehicle: CatalogVehicleCard) => void
  onOpenDetail: (vehicle: CatalogVehicleCard) => void
  onEditSelected?: (() => void) | undefined
  onUnlink: () => void
  /** Se incrementa desde fuera para volver a pedir la página (tras crear/editar). */
  refreshToken?: number
}) {
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? '')
  const [page, setPage] = useState(1)
  // Un cambio de búsqueda (prop controlada por CatalogTab) vuelve a página 1.
  const [prevQ, setPrevQ] = useState(q)
  if (q !== prevQ) {
    setPrevQ(q)
    setPage(1)
  }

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
  const visibleRows = rows.filter((v) => v.id !== selectedVehicle?.id)

  return (
    <QuotePickerListShell
      {...(categories.length > 0 || selectedVehicle
        ? {
            header: (
              <>
                {categories.length > 0 && (
                  <div
                    className={cn(
                      'overflow-x-auto pb-2',
                      searching && 'opacity-50',
                    )}
                  >
                    <div className="flex w-max gap-1.5">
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
                            'shrink-0 rounded-full border px-3 py-1 text-sm transition-colors',
                            c.id === categoryId && !searching
                              ? 'border-(--color-copper) bg-(--color-copper) text-white'
                              : 'border-(--color-line) hover:border-(--color-copper)/60',
                          )}
                        >
                          {c.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {selectedVehicle && (
                  <QuoteCatalogCard
                    vehicle={selectedVehicle}
                    selected
                    onSelect={() => {}}
                    onOpenDetail={() => onOpenDetail(selectedVehicle)}
                    onEditVehicle={onEditSelected}
                    onUnlinkVehicle={onUnlink}
                  />
                )}
              </>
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
      ) : visibleRows.length === 0 ? (
        <p className="py-10 text-center text-sm text-(--color-ink-faint)">
          {searching
            ? 'Sin coincidencias en el catálogo.'
            : 'Sin vehículos en esta categoría.'}
        </p>
      ) : (
        <div className="space-y-2.5">
          {visibleRows.map((v) => (
            <QuoteCatalogCard
              key={v.id}
              vehicle={v}
              onSelect={() => onSelect(v)}
              onOpenDetail={() => onOpenDetail(v)}
            />
          ))}
        </div>
      )}
    </QuotePickerListShell>
  )
}
