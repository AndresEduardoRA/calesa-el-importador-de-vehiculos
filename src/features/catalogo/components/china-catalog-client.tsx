'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Ship } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { SimplePagination } from '@/components/ui/simple-pagination'
import { useUrlState } from '@/hooks/use-url-state'
import { shouldClearStaleDetailId } from '@/features/catalogo/lib/china-detail-reconcile'
import {
  fetchCatalogVehicles,
  CATALOG_VEHICLES_PAGE_SIZE,
} from '@/features/cotizaciones/china/queries/catalog-vehicles.client'
import { CatalogVehicleModal } from '@/features/cotizaciones/china/components/quote/catalog-vehicle-modal'
import { ChinaQuickDrawer } from '@/features/catalogo/components/china-quick-drawer'
import { ChinaVehicleCard } from '@/features/catalogo/components/china-vehicle-card'
import { markVisited, useVisitedSnapshot } from '@/lib/visited-store'
import { chinaWebVisibility } from '@/features/catalogo/lib/web-visibility'
import type {
  CatalogBodyStyle,
  CatalogCategory,
  CatalogDrivetrain,
  CatalogFuelType,
  TransmissionType,
} from '@/types/database'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'

/**
 * Tab China de `/vehiculos`.
 *
 * Reutiliza lo que ya existe en `features/cotizaciones/china` **sin moverlo**:
 * el fetcher paginado (`fetchCatalogVehicles`) y el editor CRUD completo
 * (`CatalogVehicleModal`). El detalle de solo lectura es un `ChinaQuickDrawer`
 * propio de esta feature (mismo esqueleto que el de `vehiculos`) — no
 * `CatalogDetailBody`, que sigue viva solo para el maestro-detalle del
 * cotizador.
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
  categoryId,
  brands,
  yearMin,
  yearMax,
  fuelTypes,
  drivetrains,
  transmissions,
  bodyStyles,
  condition,
  canManage,
  canPublish,
  quoteReady,
  showChina,
}: {
  categories: CatalogCategory[]
  q: string
  categoryId: string
  /** Ficha técnica: los seis campos + condición ya parseados de la URL. */
  brands: string[]
  yearMin: number | null
  yearMax: number | null
  fuelTypes: CatalogFuelType[]
  drivetrains: CatalogDrivetrain[]
  transmissions: TransmissionType[]
  bodyStyles: CatalogBodyStyle[]
  condition: string | null
  canManage: boolean
  /** `vehicles.showcase.write`: el tab Vitrina del drawer. */
  canPublish: boolean
  quoteReady?: boolean | undefined
  /**
   * `web_settings.show_china`. Sin él no se puede decir si publicar un
   * vehículo tiene algún efecto visible: la vista pública de China lo exige
   * junto con `is_public`, `is_active` y la categoría activa.
   */
  showChina: boolean
}) {
  const router = useRouter()
  const [page, setPage] = useState(1)
  const [rows, setRows] = useState<CatalogVehicleCard[]>([])
  const [total, setTotal] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState(false)
  const [refreshToken, setRefreshToken] = useState(0)

  // Qué vehículo está abierto vive en la URL (`?cvid=`): volver desde el menú,
  // recargar o compartir el enlace reabre el mismo detalle. Limitación
  // reconocida: la lista pagina del lado del cliente, así que un deep-link a
  // un id fuera de la página actual no resuelve (igual que ya le pasa a la
  // lista de vehículos USA con un id fuera del filtro/página vigente) — eso
  // sí se limpia de la URL (ver `shouldClearStaleDetailId`), pero solo una
  // vez que el fetch resolvió: en el primer render tras cualquier montaje
  // `rows` todavía está vacío, y eso no es lo mismo que "no existe".
  const [detailId, setDetailId] = useUrlState('cvid', { history: 'push' })
  const detail = detailId ? (rows.find((v) => v.id === detailId) ?? null) : null
  const visited = useVisitedSnapshot()
  const lastVisitedAt = visited.lastAt('catalog-china')

  useEffect(() => {
    if (
      shouldClearStaleDetailId({
        detailId,
        found: detail !== null,
        loaded,
        error,
      })
    ) {
      setDetailId(null)
    }
  }, [detailId, detail, loaded, error, setDetailId])
  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<CatalogVehicleCard | null>(null)

  // Ver el comentario equivalente en `office-catalog-client.tsx`: mismo
  // contrato `?nuevo=1`, mismo motivo para el ref (distinguir apertura por
  // URL de apertura local vía "editar"), mismo criterio de precedencia
  // sobre `cvid`.
  const [nuevoParam, setNuevoParam] = useUrlState('nuevo', {
    history: 'push',
  })
  const openedViaUrl = useRef(false)

  useEffect(() => {
    if (canManage && nuevoParam === '1') {
      openedViaUrl.current = true
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setEditing(null)
      setEditorOpen(true)
      setDetailId(null)
    } else if (openedViaUrl.current && nuevoParam !== '1') {
      openedViaUrl.current = false
      setEditorOpen(false)
    }
  }, [canManage, nuevoParam, setDetailId])

  function closeEditor() {
    openedViaUrl.current = false
    setEditorOpen(false)
    setEditing(null)
    if (nuevoParam) {
      setNuevoParam(null)
    }
  }

  const searching = q.trim().length > 0

  // Un cambio de cualquier filtro (todos llegan por la URL) vuelve a página
  // 1. Una sola clave compuesta en vez de un `prevX` por campo: son 9 ahora.
  const filtersKey = JSON.stringify({
    q,
    categoryId,
    brands,
    yearMin,
    yearMax,
    fuelTypes,
    drivetrains,
    transmissions,
    bodyStyles,
    condition,
    canManage,
  })
  const [prevFiltersKey, setPrevFiltersKey] = useState(filtersKey)
  if (filtersKey !== prevFiltersKey) {
    setPrevFiltersKey(filtersKey)
    setPage(1)
  }

  useEffect(() => {
    let active = true
    fetchCatalogVehicles({
      q,
      ...(searching ? {} : categoryId ? { categoryId } : {}),
      brands,
      yearMin: yearMin ?? undefined,
      yearMax: yearMax ?? undefined,
      fuelTypes,
      drivetrains,
      transmissions,
      bodyStyles,
      condition: condition ?? undefined,
      page,
      includeInactive: canManage,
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
  }, [
    q,
    searching,
    categoryId,
    brands,
    yearMin,
    yearMax,
    fuelTypes,
    drivetrains,
    transmissions,
    bodyStyles,
    condition,
    page,
    refreshToken,
    canManage,
  ])

  const totalPages = Math.ceil(total / CATALOG_VEHICLES_PAGE_SIZE)

  // `getCatalogCategories()` trae también las inactivas (el editor las ofrece
  // marcadas), así que el mapa alcanza para resolver la cuarta condición de
  // `web.vehiculos_china` sin una lectura extra. Una categoría ausente queda
  // en `null`: "no se puede afirmar", no "inactiva".
  const categoryActiveById = new Map(categories.map((c) => [c.id, c.is_active]))

  function visibilityOf(v: CatalogVehicleCard) {
    return chinaWebVisibility({
      isPublic: v.is_public,
      isActive: v.is_active,
      deletedAt: v.deleted_at,
      categoryActive: categoryActiveById.get(v.category_id) ?? null,
      publicPriceUsd: v.public_price_usd,
      imageCount: v.images.length,
      showcaseOn: showChina,
    })
  }

  return (
    <div className="space-y-4">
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
          <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-6">
            {rows.map((v) => {
              const visitedAt = visited.at('catalog-china', v.id)
              return (
                <ChinaVehicleCard
                  key={v.id}
                  vehicle={v}
                  visitedAt={visitedAt}
                  isLastVisited={
                    visitedAt != null && visitedAt === lastVisitedAt
                  }
                  webVisibility={visibilityOf(v)}
                  onOpen={() => {
                    markVisited('catalog-china', v.id)
                    setDetailId(v.id)
                  }}
                />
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

      <ChinaQuickDrawer
        vehicle={detail}
        {...(detail ? { webVisibility: visibilityOf(detail) } : {})}
        onClose={() => setDetailId(null)}
        tabParam="ctab"
        quoteReady={quoteReady}
        canManage={canManage}
        canPublish={canPublish}
        onSaved={() => {
          setRefreshToken((t) => t + 1)
          router.refresh()
        }}
        onEdit={
          detail
            ? () => {
                setEditing(detail)
                setEditorOpen(true)
              }
            : undefined
        }
      />

      {editorOpen && (
        <CatalogVehicleModal
          open={editorOpen}
          onClose={closeEditor}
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
