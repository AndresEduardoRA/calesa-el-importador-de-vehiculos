'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Plus, Ship, ImageOff } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { SimplePagination } from '@/components/ui/simple-pagination'
import { cn, fmtUsd } from '@/lib/utils'
import {
  fetchCatalogVehicles,
  CATALOG_VEHICLES_PAGE_SIZE,
} from '@/features/cotizaciones/china/queries/catalog-vehicles.client'
import { CatalogDetailBody } from '@/features/cotizaciones/china/components/quote/catalog-detail-body'
import { CatalogVehicleModal } from '@/features/cotizaciones/china/components/quote/catalog-vehicle-modal'
import { Modal } from '@/components/ui/modal'
import {
  VisitedBadge,
  VisitedDot,
  visitedCardClass,
  visitedTitleClass,
} from '@/components/ui/visited'
import { markVisited, useVisitedSnapshot } from '@/lib/visited-store'
import type { CatalogCategory } from '@/types/database'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'

/**
 * Tab China de `/catalogo`.
 *
 * Reutiliza lo que ya existe en `features/cotizaciones/china` **sin moverlo**:
 * el fetcher paginado (`fetchCatalogVehicles`), la ficha de solo lectura
 * (`CatalogDetailBody`) y el editor CRUD completo (`CatalogVehicleModal`).
 *
 * Lo que NO se reutiliza es `CatalogPickerList`: es un *picker* del cotizador
 * —vive dentro de `QuotePickerListShell` y su API gira alrededor de
 * `selectedVehicle` / `onSelect` / `onUnlink`, es decir "vincular este vehículo
 * a la cotización"—. Fuera de una cotización esos controles no significan nada,
 * así que la grilla de navegación es propia y son ~40 líneas.
 *
 * A diferencia del tab Oficina, la lista se pide desde el browser: el fetcher
 * de China ya es cliente y pagina server-side contra PostgREST. Reescribirlo
 * como query `server-only` solo para esta página sería duplicarlo.
 */
export function ChinaCatalogClient({
  categories,
  q,
  canManage,
}: {
  categories: CatalogCategory[]
  q: string
  canManage: boolean
}) {
  const router = useRouter()
  const [categoryId, setCategoryId] = useState('')
  const [page, setPage] = useState(1)
  const [rows, setRows] = useState<CatalogVehicleCard[]>([])
  const [total, setTotal] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState(false)
  const [refreshToken, setRefreshToken] = useState(0)

  const [detail, setDetail] = useState<CatalogVehicleCard | null>(null)
  const visited = useVisitedSnapshot()
  const lastVisitedAt = visited.lastAt('catalog-china')
  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<CatalogVehicleCard | null>(null)

  const searching = q.trim().length > 0

  // Un cambio de búsqueda (llega por la URL) vuelve a página 1.
  const [prevQ, setPrevQ] = useState(q)
  if (q !== prevQ) {
    setPrevQ(q)
    setPage(1)
  }

  useEffect(() => {
    let active = true
    fetchCatalogVehicles({
      q,
      ...(searching ? {} : categoryId ? { categoryId } : {}),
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

  const totalPages = Math.ceil(total / CATALOG_VEHICLES_PAGE_SIZE)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Buscar atraviesa todas las categorías, por eso las pills se apagan. */}
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            disabled={searching}
            onClick={() => {
              setCategoryId('')
              setPage(1)
            }}
            className={cn(
              'rounded-full px-3 py-1 text-xs font-medium transition-colors',
              !categoryId
                ? 'bg-(--color-copper) text-white'
                : 'bg-(--color-surface-2) text-(--color-ink-faint) hover:text-(--color-ink)',
              searching && 'opacity-40',
            )}
          >
            Todas
          </button>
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
                'rounded-full px-3 py-1 text-xs font-medium transition-colors',
                categoryId === c.id
                  ? 'bg-(--color-copper) text-white'
                  : 'bg-(--color-surface-2) text-(--color-ink-faint) hover:text-(--color-ink)',
                searching && 'opacity-40',
              )}
            >
              {c.name}
            </button>
          ))}
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => {
              setEditing(null)
              setEditorOpen(true)
            }}
            className="btn btn-copper btn-sm gap-1"
          >
            <Plus size={15} /> Nuevo vehículo
          </button>
        )}
      </div>

      {!loaded ? (
        <p className="py-12 text-center text-sm text-(--color-ink-faint)">
          <Loader2 size={15} className="mr-1 inline animate-spin" />
          Cargando catálogo…
        </p>
      ) : error ? (
        <p className="rounded border border-(--color-rust)/40 bg-(--color-rust)/5 px-3 py-2 text-sm text-(--color-rust)">
          No se pudo cargar el catálogo China.
        </p>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<Ship size={32} />}
          title="Sin resultados"
          description={
            searching
              ? 'Ningún vehículo del catálogo China coincide con la búsqueda.'
              : 'Todavía no hay vehículos en esta categoría.'
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {rows.map((v) => {
              const visitedAt = visited.at('catalog-china', v.id)
              return (
                <div
                  key={v.id}
                  className={cn(
                    'group overflow-hidden rounded-lg border transition-shadow hover:shadow-md',
                    visitedAt != null
                      ? visitedCardClass(true)
                      : 'border-(--color-line) bg-(--color-surface)',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => {
                      markVisited('catalog-china', v.id)
                      setDetail(v)
                    }}
                    className="block w-full text-left"
                  >
                    <div className="relative aspect-[4/3] w-full bg-(--color-surface-2)">
                      {v.images[0]?.url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={v.images[0].url}
                          alt={v.description}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center text-(--color-ink-faint)">
                          <ImageOff size={28} />
                        </span>
                      )}
                      {visitedAt != null && (
                        <span className="absolute bottom-2 left-2">
                          <VisitedBadge
                            at={visitedAt}
                            last={visitedAt === lastVisitedAt}
                          />
                        </span>
                      )}
                    </div>
                    <div className="space-y-1 p-3">
                      <p
                        className={cn(
                          'flex min-w-0 items-center gap-1.5 text-sm font-semibold',
                          visitedTitleClass(visitedAt != null),
                        )}
                      >
                        {visitedAt != null && <VisitedDot />}
                        <span className="truncate">{v.description}</span>
                      </p>
                      <p className="truncate text-xs text-(--color-ink-faint)">
                        {[v.model, v.year].filter(Boolean).join(' · ') || '—'}
                      </p>
                      <p className="tabular pt-1 text-base font-bold text-(--color-copper)">
                        {fmtUsd(v.fob_usd)}
                      </p>
                    </div>
                  </button>
                  {canManage && (
                    <div className="border-t border-(--color-line) px-3 py-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(v)
                          setEditorOpen(true)
                        }}
                        className="btn btn-ghost btn-sm"
                      >
                        Editar
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          <SimplePagination
            page={page}
            totalPages={totalPages}
            onChange={setPage}
          />
        </>
      )}

      {detail && (
        <Modal
          open={detail !== null}
          onClose={() => setDetail(null)}
          title={detail.description}
          size="lg"
        >
          <CatalogDetailBody vehicle={detail} />
        </Modal>
      )}

      {editorOpen && (
        <CatalogVehicleModal
          open={editorOpen}
          onClose={() => setEditorOpen(false)}
          categories={categories}
          vehicle={editing}
          onSaved={() => {
            setRefreshToken((t) => t + 1)
            router.refresh()
          }}
        />
      )}
    </div>
  )
}
