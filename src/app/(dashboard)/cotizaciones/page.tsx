import Link from 'next/link'
import { Plus, FileText, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { FilterBar } from '@/components/ui/filter-bar'
import { PaginationBar } from '@/components/ui/pagination'
import { QuoteAccordionItem } from '@/features/cotizaciones/list/components/quote-accordion'
import type { QuoteWithLinks } from '@/features/cotizaciones/list/components/quote-list-item'
import { normalizeSearch } from '@/lib/utils'
import {
  reportQuote,
  invalidateQuote,
  reactivateQuote,
  deleteQuote,
  toggleQuoteFavorite,
} from '../../../features/cotizaciones/actions'

export const dynamic = 'force-dynamic'

// Use leads directly (same RLS as leads_safe) to avoid PostgREST view-cache
// ambiguity after the leads_safe view was recreated by the migration.
const SELECT = [
  'id, created_at, created_by',
  'auction, fob_or_msrp, crane, transport, commission, documentation',
  'blue_dollar, official_dollar, unified_dollar, fees_percent, transfer_percent',
  'computed_fees, computed_transfer_usa, computed_cif',
  'computed_tax_ga, computed_tax_iva, computed_tax_ice, computed_tax_total',
  'computed_policy, computed_total_usd, computed_total_bob, computed_total_usd_blue, computed_total_unified',
  'participation_guarantee, show_participation_guarantee, favorites_count, reports_count',
  'hybrid_export_cost, special_usa_account_enabled, special_usa_account, constants_snapshot',
  'import_source, china_snapshot, catalog_vehicle_id',
  'status, kind, reference_url, title',
  'invoice_number, invoice_url, invoice_amount_usd, invoice_date',
  'exchange_mode, show_bob',
  'vehicle:vehicles(id, name, lot, year, image_url, image_url_2, image_url_3, image_url_4, image_url_5, source_url, auction_date, auction_end_at, yard_time_zone, color, mileage, transmission, engine_type, cylinders, drivetrain, fuel_type, primary_damage, secondary_damage, has_key, run_and_drive, title_code)',
  'lead:leads_safe(id, full_name)',
  'creator:profiles!quotes_created_by_fkey(handle, full_name)',
].join(', ')

const PAGE_SIZE = 20
const SEARCH_CAP = 500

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
  const supabase = await createClient()

  // Current advisor profile — se usa como "Asesor" en el compartir, no el creador de la cotización.
  const advisor = {
    name: profile.full_name ?? null,
    phone: profile.phone ?? null,
  }

  // Fetch all quote IDs favorited by the current user (used for filter + isFav init)
  const { data: allFavData } = await supabase
    .from('quote_favorites')
    .select('quote_id')
  const userFavSet = new Set(
    (allFavData ?? []).map((f) => f.quote_id as string),
  )
  const userFavIds = [...userFavSet]

  const { data: settingsRow } = await supabase
    .from('app_settings')
    .select('quote_exchange_mode')
    .eq('id', 1)
    .maybeSingle()
  const exchangeMode = (settingsRow?.quote_exchange_mode ?? 'both') as
    'official' | 'blue' | 'both'

  let quotes: QuoteWithLinks[] | null = null
  let total = 0
  let page = 1
  let queryError: string | null = null

  // Fetch vehicle name for the banner when filtering by vehicle_id
  let filteredVehicleName: string | null = null
  let filteredVehicleLot: string | null = null
  if (vehicleIdFilter) {
    const { data: vd } = await supabase
      .from('vehicles')
      .select('name, lot')
      .eq('id', vehicleIdFilter)
      .maybeSingle()
    filteredVehicleName = vd?.name ?? null
    filteredVehicleLot = vd?.lot ?? null
  }

  const isFavoritesFilter = ownerFilter === 'favorites'

  if (isFavoritesFilter && userFavIds.length === 0) {
    // User has no favorites — skip DB query, show empty state
    quotes = []
    total = 0
  } else if (vehicleIdFilter) {
    // Filter by specific vehicle — server-side paginated
    page = Math.max(1, parseInt(pageParam ?? '1', 10) || 1)
    const from = (page - 1) * PAGE_SIZE
    const to = from + PAGE_SIZE - 1

    let query = supabase
      .from('quotes')
      .select(SELECT, { count: 'exact' })
      .eq('vehicle_id', vehicleIdFilter)
      .order('created_at', { ascending: false })

    if (statusFilter) {
      query = query.eq('status', statusFilter)
    }
    if (ownerFilter === 'mine') {
      query = query.eq('created_by', profile.id)
    }
    if (isFavoritesFilter) {
      query = query.in('id', userFavIds)
    }

    const { data, count, error } = await query.range(from, to)
    if (error) {
      queryError = error.message
    } else {
      quotes = data as unknown as QuoteWithLinks[] | null
      total = count ?? 0
    }
  } else if (lq) {
    // Free-text search spans joined fields (vehicle.name, vehicle.lot, lead.full_name) so we
    // fetch a capped batch and filter client-side. Pagination is disabled.
    let query = supabase
      .from('quotes')
      .select(SELECT)
      .order('created_at', { ascending: false })
      .limit(SEARCH_CAP)

    if (statusFilter) {
      query = query.eq('status', statusFilter)
    }
    if (ownerFilter === 'mine') {
      query = query.eq('created_by', profile.id)
    }
    if (isFavoritesFilter) {
      query = query.in('id', userFavIds)
    }

    const { data, error } = await query
    if (error) {
      queryError = error.message
    } else {
      const raw = data as unknown as QuoteWithLinks[] | null
      quotes =
        raw?.filter((qt) => {
          const vehicle = normalizeSearch(qt.vehicle?.name ?? '')
          const lot = normalizeSearch(qt.vehicle?.lot ?? '')
          const lead = normalizeSearch(qt.lead?.full_name ?? '')
          const title = normalizeSearch(qt.title ?? '')
          return (
            vehicle.includes(lq) ||
            lot.includes(lq) ||
            lead.includes(lq) ||
            title.includes(lq)
          )
        }) ?? null
      total = quotes?.length ?? 0
    }
  } else {
    // No search — full server-side pagination.
    page = Math.max(1, parseInt(pageParam ?? '1', 10) || 1)
    const from = (page - 1) * PAGE_SIZE
    const to = from + PAGE_SIZE - 1

    let query = supabase
      .from('quotes')
      .select(SELECT, { count: 'exact' })
      .order('created_at', { ascending: false })

    if (statusFilter) {
      query = query.eq('status', statusFilter)
    }
    if (ownerFilter === 'mine') {
      query = query.eq('created_by', profile.id)
    }
    if (isFavoritesFilter) {
      query = query.in('id', userFavIds)
    }

    const { data, count, error } = await query.range(from, to)
    if (error) {
      queryError = error.message
    } else {
      quotes = data as unknown as QuoteWithLinks[] | null
      total = count ?? 0
    }
  }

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
            {filteredVehicleName ?? '—'}
            {filteredVehicleLot && (
              <span className="ml-1 text-(--color-ink-faint)">
                · Lote {filteredVehicleLot}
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

      {lq && total >= SEARCH_CAP && (
        <p className="text-xs text-(--color-ink-faint)">
          Mostrando hasta {SEARCH_CAP} resultados. Usa términos más específicos
          para acotar.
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
              pageSize={PAGE_SIZE}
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
