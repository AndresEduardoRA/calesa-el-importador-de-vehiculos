import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { normalizeSearch } from '@/lib/utils'
import { parseVehicleFilters } from '@/features/vehiculos/lib/vehicles-filters'
import type { FilterSearchParams } from '@/lib/filter-params'
import type { Profile, Vehicle, VehicleState } from '@/types/database'
import type {
  ExchangeMode,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'
import type {
  ResSummary,
  VehicleFollowUpPreview,
} from '@/features/vehiculos/types'

export const VEHICLES_LIST_PAGE_SIZE = 20

export interface VehiclesListParams {
  /** searchParams crudos de la página: la URL es la fuente de verdad. */
  searchParams: FilterSearchParams
  page: number
}

export interface VehiclesListData {
  list: Vehicle[]
  total: number
  states: VehicleState[] | null
  stateMap: Map<string, VehicleState>
  resSummary: Map<string, ResSummary>
  /** Hasta 3 cotizaciones por vehículo, de la más antigua a la más reciente. */
  quotesByVehicle: Map<string, QuoteWithLinks[]>
  vFollowUpsByVehicle: Map<string, VehicleFollowUpPreview[]>
  creatorsByVehicle: Map<string, string>
  advisor: { name: string | null; phone: string | null } | null
  exchangeMode: ExchangeMode
}

type QuoteRow = Omit<QuoteWithLinks, 'vehicle' | 'lead'> & {
  vehicle_id: string | null
  lead: { id: string | null; full_name: string | null } | null
}

/**
 * Todo el estado de datos de la página de inventario: lista filtrada/paginada,
 * estados, resumen de reservas, previews de cotizaciones y seguimientos,
 * creadores, perfil del asesor y modo de cambio. Espeja `getQuotesList`.
 */
export async function getVehiclesListData({
  searchParams,
  page,
}: VehiclesListParams): Promise<VehiclesListData> {
  const q = searchParams.q
  const subasta = searchParams.subasta
  const f = parseVehicleFilters(searchParams)
  const from = (page - 1) * VEHICLES_LIST_PAGE_SIZE
  const to = from + VEHICLES_LIST_PAGE_SIZE - 1
  const supabase = await createClient()

  // Current advisor profile for social arts
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const advisor = user
    ? await supabase
        .from('profiles')
        .select('full_name, phone')
        .eq('id', user.id)
        .maybeSingle()
        .then(({ data }) => ({
          name: data?.full_name ?? null,
          phone: data?.phone ?? null,
        }))
    : null

  const { data: settingsRow } = await supabase
    .from('app_settings')
    .select('quote_exchange_mode')
    .eq('id', 1)
    .maybeSingle()
  const exchangeMode = (settingsRow?.quote_exchange_mode ??
    'both') as ExchangeMode

  const { data: states } = await supabase
    .from('vehicle_states')
    .select('*')
    .order('sort_order')
  const stateMap = new Map(states?.map((s) => [s.id, s]) ?? [])

  let query = supabase
    .from('vehicles')
    .select('*', { count: 'exact' })
    .is('deleted_at', null)
    .order('created_at', { ascending: false })

  if (q) {
    const nq = normalizeSearch(q)
    query = query.or(`name.ilike.%${nq}%,lot.ilike.%${nq}%`)
  }

  // ── Panel de filtros ───────────────────────────────────────────────────────
  if (f.states.length > 0) {
    query = query.in('current_state_id', f.states)
  }
  if (f.saleStatus.length > 0) {
    query = query.in('sale_status', f.saleStatus)
  }
  if (f.saleFlags.length > 0) {
    // `sale_flags` es text[]: basta con que comparta una modalidad.
    query = query.overlaps('sale_flags', f.saleFlags)
  }
  if (f.auctionFrom) {
    query = query.gte('auction_end_at', f.auctionFrom)
  }
  if (f.auctionTo) {
    query = query.lte('auction_end_at', f.auctionTo)
  }
  if (f.priceMin != null) {
    query = query.gte('buy_now_price', f.priceMin)
  }
  if (f.priceMax != null) {
    query = query.lte('buy_now_price', f.priceMax)
  }
  if (f.retailMin != null) {
    query = query.gte('estimated_retail_value', f.retailMin)
  }
  if (f.retailMax != null) {
    query = query.lte('estimated_retail_value', f.retailMax)
  }
  if (f.yearMin != null) {
    query = query.gte('year', f.yearMin)
  }
  if (f.yearMax != null) {
    query = query.lte('year', f.yearMax)
  }
  if (f.mileageMin != null) {
    query = query.gte('mileage', f.mileageMin)
  }
  if (f.mileageMax != null) {
    query = query.lte('mileage', f.mileageMax)
  }
  if (f.fuel.length > 0) {
    query = query.in('fuel_type', f.fuel)
  }
  if (f.transmission.length > 0) {
    query = query.in('transmission', f.transmission)
  }
  if (f.drivetrain.length > 0) {
    query = query.in('drivetrain', f.drivetrain)
  }
  if (f.titleCode.length > 0) {
    query = query.in('title_code', f.titleCode)
  }
  if (f.runAndDrive != null) {
    query = query.eq('run_and_drive', f.runAndDrive)
  }
  if (f.hasKey != null) {
    query = query.eq('has_key', f.hasKey)
  }
  if (f.ports.length > 0) {
    query = query.in('port_id', f.ports)
  }
  if (f.hasLead === true) {
    query = query.not('current_lead_id', 'is', null)
  } else if (f.hasLead === false) {
    query = query.is('current_lead_id', null)
  }

  if (subasta === 'activa') {
    query = query
      .not('auction_end_at', 'is', null)
      .gt('auction_end_at', new Date().toISOString())
  } else if (subasta === 'proxima') {
    query = (query as typeof query)
      .in('sale_status', ['FUTURE', 'PRE_BID'])
      .order('auction_date', { ascending: true })
  }

  const { data: vehicles, count } = await query.range(from, to)
  const list = (vehicles as Vehicle[] | null) ?? []
  const total = count ?? 0

  // ── Creator profiles ───────────────────────────────────────────────────────
  const creatorIds = [...new Set(list.map((v) => v.created_by))]
  const creatorsByVehicle = new Map<string, string>()

  if (creatorIds.length > 0) {
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, full_name, handle')
      .in('id', creatorIds)
      .returns<Pick<Profile, 'id' | 'full_name' | 'handle'>[]>()

    const profileMap = new Map(
      (profiles ?? []).map((p) => [p.id, p.full_name || p.handle || '—']),
    )
    for (const v of list) {
      const name = profileMap.get(v.created_by)
      if (name) {
        creatorsByVehicle.set(v.id, name)
      }
    }
  }

  // ── Reservation summary, quotes, and vehicle follow-ups ────────────────────
  const vehicleIds = list.map((v) => v.id)
  const resSummary = new Map<string, ResSummary>()
  const quotesByVehicle = new Map<string, QuoteWithLinks[]>()
  const vFollowUpsByVehicle = new Map<string, VehicleFollowUpPreview[]>()

  if (vehicleIds.length > 0) {
    const [resResult, quoteResult, fuResult] = await Promise.all([
      supabase
        .from('vehicle_reservations')
        .select('vehicle_id, status')
        .in('vehicle_id', vehicleIds)
        .in('status', ['pending', 'confirmed']),
      supabase
        .from('quotes')
        .select(
          [
            'id, vehicle_id, created_at, created_by',
            'auction, fob_or_msrp, crane, transport, commission, documentation, hybrid_export_cost',
            'special_usa_account_enabled, special_usa_account',
            'blue_dollar, official_dollar, fees_percent, transfer_percent',
            'computed_fees, computed_transfer_usa, computed_cif',
            'computed_tax_ga, computed_tax_iva, computed_tax_ice, computed_tax_total',
            'computed_policy, computed_total_usd, computed_total_bob, computed_total_usd_blue, computed_total_unified',
            'participation_guarantee, show_participation_guarantee, constants_snapshot, import_source, china_snapshot, catalog_vehicle_id',
            'status, kind, reference_url, title',
            'invoice_number, invoice_url, invoice_amount_usd, invoice_date',
            'exchange_mode, show_bob, unified_dollar, favorites_count, reports_count',
            'creator:profiles!quotes_created_by_fkey(full_name, handle)',
            'lead:leads_safe(id, full_name)',
          ].join(', '),
        )
        .in('vehicle_id', vehicleIds)
        // Ascendente: la card del inventario muestra la PRIMERA cotización del
        // vehículo (a diferencia del listado de cotizaciones, que colapsa a la
        // más reciente). Ordenar aquí y no en el cliente es lo que garantiza
        // que la primera esté en el lote incluso con más de 3 cotizaciones.
        .order('created_at', { ascending: true }),
      supabase
        .from('vehicle_follow_ups')
        .select('id, vehicle_id, type, summary, happened_at')
        .in('vehicle_id', vehicleIds)
        .is('deleted_at', null)
        .order('happened_at', { ascending: false })
        .returns<VehicleFollowUpPreview[]>(),
    ])

    for (const r of resResult.data ?? []) {
      const s = resSummary.get(r.vehicle_id) ?? {
        pending: 0,
        has_confirmed: false,
      }
      if (r.status === 'pending') {
        s.pending++
      }
      if (r.status === 'confirmed') {
        s.has_confirmed = true
      }
      resSummary.set(r.vehicle_id, s)
    }

    for (const q of (quoteResult.data as unknown as QuoteRow[]) ?? []) {
      if (!q.vehicle_id) {
        continue
      }
      const vehicle = list.find((v) => v.id === q.vehicle_id)
      if (!vehicle) {
        continue
      }
      const arr = quotesByVehicle.get(q.vehicle_id) ?? []
      if (arr.length < 3) {
        const quoteWithLinks: QuoteWithLinks = {
          ...q,
          vehicle,
          lead:
            q.lead?.id && q.lead?.full_name
              ? { id: q.lead.id, full_name: q.lead.full_name }
              : null,
        }
        arr.push(quoteWithLinks)
        quotesByVehicle.set(q.vehicle_id, arr)
      }
    }

    for (const fu of fuResult.data ?? []) {
      const arr = vFollowUpsByVehicle.get(fu.vehicle_id) ?? []
      if (arr.length < 3) {
        arr.push(fu)
        vFollowUpsByVehicle.set(fu.vehicle_id, arr)
      }
    }
  }

  return {
    list,
    total,
    states,
    stateMap,
    resSummary,
    quotesByVehicle,
    vFollowUpsByVehicle,
    creatorsByVehicle,
    advisor,
    exchangeMode,
  }
}
