import Link from 'next/link'
import { Plus, FileText, X } from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { FilterBar } from '@/components/ui/filter-bar'
import { PaginationBar } from '@/components/ui/pagination'
import { QuoteAccordionItem } from '@/features/cotizaciones/list/components/quote-accordion'
import { normalizeSearch } from '@/lib/utils'
import {
  getDefaultExchangeMode,
  getQuotesList,
  getUserFavoriteQuoteIds,
  getVehicleFilterInfo,
  QUOTES_LIST_PAGE_SIZE,
  QUOTES_SEARCH_CAP,
} from '@/features/cotizaciones/queries/quotes-list'
import {
  reportQuote,
  invalidateQuote,
  reactivateQuote,
  deleteQuote,
  toggleQuoteFavorite,
} from '@/features/cotizaciones/actions'

export const dynamic = 'force-dynamic'

export default async function CotizacionesPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string
    page?: string
    status?: string
    owner?: string
    vehicle_id?: string
  }>
}) {
  const sp = await searchParams
  const {
    q,
    page: pageParam,
    status: statusFilter,
    owner: ownerFilter,
    vehicle_id: vehicleIdFilter,
  } = sp
  const lq = q ? normalizeSearch(q.trim()) : ''

  const profile = await requireProfile()
  const { role } = await getPerspective()

  // Current advisor profile — se usa como "Asesor" en el compartir, no el creador de la cotización.
  const advisor = {
    name: profile.full_name ?? null,
    phone: profile.phone ?? null,
  }

  const userFavSet = await getUserFavoriteQuoteIds()
  const exchangeMode = await getDefaultExchangeMode()

  const vehicleFilter = vehicleIdFilter
    ? await getVehicleFilterInfo(vehicleIdFilter)
    : null

  const {
    quotes,
    total,
    page,
    error: queryError,
  } = await getQuotesList({
    search: lq,
    page: Math.max(1, parseInt(pageParam ?? '1', 10) || 1),
    statusFilter,
    ownerFilter,
    vehicleIdFilter,
    currentUserId: profile.id,
    userFavIds: [...userFavSet],
  })

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Historial"
        title="Cotizaciones"
        subtitle={'Todas las cotizaciones del sistema.'}
        action={
          <Link href="/cotizaciones/nuevo" className="btn btn-copper btn-sm">
            <Plus size={15} /> Nueva cotización
          </Link>
        }
      />

      {vehicleIdFilter && (
        <div className="flex items-center gap-2 rounded-lg border border-(--color-copper)/30 bg-(--color-copper)/5 px-3 py-2 text-sm">
          <span className="text-(--color-copper)">Filtrando por vehículo:</span>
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

      <FilterBar
        placeholder="Buscar por vehículo, lote o cliente…"
        extraFilters={[
          {
            param: 'owner',
            label: 'Ver',
            options: [
              { value: 'mine', label: 'Mis cotizaciones' },
              { value: 'favorites', label: 'Mis favoritos' },
            ],
          },
          {
            param: 'status',
            label: 'Estado',
            options: [
              { value: 'active', label: 'Activas' },
              { value: 'reported', label: 'Reportadas' },
              { value: 'invalid', label: 'Inválidas' },
            ],
          },
        ]}
      />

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

      {quotes && quotes.length > 0 ? (
        <>
          <div className="grid gap-3">
            {quotes.map((qt) => (
              <div key={qt.id}>
                <QuoteAccordionItem
                  quote={qt}
                  currentUserId={profile.id}
                  currentUserRole={role}
                  onReport={reportQuote}
                  onInvalidate={invalidateQuote}
                  onReactivate={reactivateQuote}
                  onDelete={deleteQuote}
                  onToggleFavorite={toggleQuoteFavorite}
                  exchangeMode={exchangeMode}
                  initialIsFav={userFavSet.has(qt.id)}
                  advisor={advisor}
                />
              </div>
            ))}
          </div>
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
    </div>
  )
}
