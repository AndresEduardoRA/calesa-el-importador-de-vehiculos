import Link from 'next/link'
import { Plus, FileText, X } from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { FilterShell } from '@/components/ui/filters'
import { PaginationBar } from '@/components/ui/pagination'
import { QuotesListClient } from '@/features/cotizaciones/components/quotes-list-client'
import { normalizeSearch } from '@/lib/utils'
import {
  buildQuoteFilterGroups,
  parseQuoteFilters,
} from '@/features/cotizaciones/lib/quotes-filters'
import { getQuoteFilterOptions } from '@/features/cotizaciones/queries/quote-filter-options'
import { getChinaQuoteAccess } from '@/features/china/queries/china-quote-access'
import { getSoldVehicleInfo } from '@/features/cotizaciones/queries/sold-vehicles'
import {
  getQuoteDisplaySettings,
  getQuotesList,
  getUserFavoriteQuoteIds,
  getVehicleFilterInfo,
  QUOTES_COLLAPSE_SCAN_CAP,
  QUOTES_LIST_PAGE_SIZE,
  QUOTES_SEARCH_CAP,
} from '@/features/cotizaciones/queries/quotes-list'
import type { FilterSearchParams } from '@/lib/filter-params'

export const dynamic = 'force-dynamic'

export default async function CotizacionesPage({
  searchParams,
}: {
  searchParams: Promise<FilterSearchParams>
}) {
  const sp = await searchParams
  const { q, page: pageParam, vehicle_id: vehicleIdFilter } = sp
  const lq = q ? normalizeSearch(q.trim()) : ''

  const profile = await requireProfile()
  const { role } = await getPerspective()

  // Current advisor profile — se usa como "Asesor" en el compartir, no el creador de la cotización.
  const advisor = {
    name: profile.full_name ?? null,
    phone: profile.phone ?? null,
  }

  const userFavSet = await getUserFavoriteQuoteIds()
  const chinaAccess = await getChinaQuoteAccess()
  const displayDefaults = await getQuoteDisplaySettings()
  const filters = parseQuoteFilters(sp)
  const collapseByVehicle = !filters.showAllQuotes

  const [vehicleFilter, filterOptions] = await Promise.all([
    vehicleIdFilter ? getVehicleFilterInfo(vehicleIdFilter) : null,
    getQuoteFilterOptions(),
  ])

  const {
    quotes,
    total,
    page,
    error: queryError,
    quoteCountByVehicle,
    pairSiblings,
  } = await getQuotesList({
    search: lq,
    page: Math.max(1, parseInt(pageParam ?? '1', 10) || 1),
    searchParams: sp,
    vehicleIdFilter,
    currentUserId: profile.id,
    userFavIds: [...userFavSet],
    // Un vehículo, un item: se muestra su cotización más reciente y el resto
    // queda a un clic (línea "N cotizaciones de este vehículo" → `?vehicle_id=`).
    // Toggleable desde el filtro "Agrupación" ("Ver todas" en el grupo Vista).
    collapseByVehicle,
  })

  // Qué vehículos de esta página ya se vendieron: una sola consulta para todas
  // las cards, no una por card. Las preventas hermanas NO se tocan — sólo se
  // avisa, con link a la cotización que cerró la venta.
  const { byVehicle: soldByVehicle, byOfficeVehicle: soldByOfficeVehicle } =
    await getSoldVehicleInfo({
      vehicleIds: [
        ...new Set(
          (quotes ?? []).flatMap((q) => (q.vehicle ? [q.vehicle.id] : [])),
        ),
      ],
      officeVehicleIds: [
        ...new Set(
          (quotes ?? []).flatMap((q) =>
            q.office_vehicle_id ? [q.office_vehicle_id] : [],
          ),
        ),
      ],
    })

  return (
    <div className="section space-y-6">
      <PageHeader
        title="Cotizaciones"
        subtitle={'Todas las cotizaciones del sistema.'}
        action={
          <Link href="/cotizaciones/nuevo" className="btn btn-copper">
            <Plus size={15} /> Nueva cotización
          </Link>
        }
      />

      <FilterShell
        storageKey="cotizaciones"
        searchPlaceholder="Buscar por vehículo, lote o cliente…"
        groups={buildQuoteFilterGroups(filterOptions)}
        toolbarExtra={
          <>
            {vehicleIdFilter && (
              <div className="flex items-center gap-2 rounded-lg border border-(--color-copper)/30 bg-(--color-copper)/5 px-3 py-2 text-sm">
                <span className="text-(--color-copper)">
                  Filtrando por vehículo:
                </span>
                <span className="font-medium">
                  {vehicleFilter?.name ?? '—'}
                  {vehicleFilter?.lot && (
                    <span className="ml-1 text-(--color-ink-faint)">
                      · Lote {vehicleFilter.lot}
                    </span>
                  )}
                </span>
                <Link
                  href="/cotizaciones"
                  className="ml-auto flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-(--color-ink-faint) hover:bg-(--color-surface-2)"
                >
                  <X size={12} />
                  Quitar filtro
                </Link>
              </div>
            )}

            {queryError && (
              <p className="rounded border border-(--color-rust)/40 bg-(--color-rust)/5 px-3 py-2 text-sm text-(--color-rust)">
                Error al cargar cotizaciones: {queryError}
              </p>
            )}

            {lq && total >= QUOTES_SEARCH_CAP && (
              <p className="text-xs text-(--color-ink-faint)">
                Mostrando hasta {QUOTES_SEARCH_CAP} resultados. Usa términos más
                específicos para acotar.
              </p>
            )}

            {!lq && collapseByVehicle && total >= QUOTES_COLLAPSE_SCAN_CAP && (
              <p className="text-xs text-(--color-ink-faint)">
                Agrupado sobre las últimas {QUOTES_COLLAPSE_SCAN_CAP}{' '}
                cotizaciones. Con más resultados que eso puede faltar algún
                vehículo — usa los filtros para acotar.
              </p>
            )}
          </>
        }
      >
        {quotes && quotes.length > 0 ? (
          <>
            <QuotesListClient
              quotes={quotes}
              quoteCountByVehicle={quoteCountByVehicle}
              pairSiblings={pairSiblings}
              soldByVehicle={soldByVehicle}
              soldByOfficeVehicle={soldByOfficeVehicle}
              currentUserId={profile.id}
              currentUserRole={role}
              displayDefaults={displayDefaults}
              favIds={[...userFavSet]}
              advisor={advisor}
              chinaAccess={chinaAccess}
            />
            {(!lq || vehicleIdFilter) && (
              <PaginationBar
                page={page}
                pageSize={QUOTES_LIST_PAGE_SIZE}
                total={total}
                searchParams={sp}
                basePath="/cotizaciones"
              />
            )}
          </>
        ) : (
          <EmptyState
            icon={<FileText size={32} />}
            title="Sin cotizaciones"
            description={
              lq
                ? 'No hay cotizaciones que coincidan con la búsqueda.'
                : 'Crea tu primera cotización usando el botón de arriba.'
            }
            action={
              !lq ? (
                <Link
                  href="/cotizaciones/nuevo"
                  className="btn btn-copper btn-sm"
                >
                  <Plus size={15} /> Nueva cotización
                </Link>
              ) : undefined
            }
          />
        )}
      </FilterShell>
    </div>
  )
}
