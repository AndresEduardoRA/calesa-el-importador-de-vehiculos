'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import {
  computeQuote,
  quoteInsertRow,
  type QuoteInputs,
} from '@/features/cotizaciones/usa/lib/build-quote-usa'
import type { CopartScrapedData } from '@/features/vehiculos/actions/actions-copart'
import type { LeadSafe, Vehicle } from '@/types/database'
import type { QuoteWithLinks } from '@/features/cotizaciones/list/components/quote-list-item'

// ── Helpers ─────────────────────────────────────────────────────────────────

const normFuel = (v: string | null) =>
  v?.toLowerCase() === 'gas' ? 'gasolina' : v

const ALLOWED_SALE_FLAGS = new Set([
  'BUY_NOW',
  'PRE_BID_OPEN',
  'HAS_RESERVE',
  'PURE_SALE',
])

/** Lee el array de checkboxes sale_flags (text[]). Usa getAll, no get. */
function readSaleFlags(formData: FormData): string[] {
  return formData
    .getAll('sale_flags')
    .map((v) => String(v).trim())
    .filter((v) => ALLOWED_SALE_FLAGS.has(v))
}

// ── Save quote ──────────────────────────────────────────────────────────────

export async function saveQuote(
  inputs: QuoteInputs,
  links: {
    vehicle_id?: string | null
    lead_id?: string | null
    vehicle_type?: string | null
    reference_url?: string | null
    kind?: string | null
    invoice_number?: string | null
    invoice_url?: string | null
    invoice_amount_usd?: number | null
    invoice_date?: string | null
    title?: string | null
    show_participation_guarantee?: boolean
    exchange_mode?: 'official' | 'blue' | 'both' | null
    show_bob?: boolean
  },
) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const computed = computeQuote(inputs)
  const row = quoteInsertRow(inputs, computed, user.id, links)

  const { error } = await supabase.from('quotes').insert(row)

  if (error) {
    return { error: error.message }
  }

  // if (links.vehicle_id) {
  //   const { error: vehicleError } = await supabase.rpc("update_vehicle_price", {
  //     p_vehicle_id: links.vehicle_id,
  //     p_price: computed.computed_total_usd_blue,
  //   });

  //   if (vehicleError) return { error: vehicleError.message };
  // }

  revalidatePath('/cotizaciones')
  redirect('/cotizaciones')
}

// ── Última cotización entregada de un vehículo ──────────────────────────────
// "Entregada" = kind='final' AND status='active'. Devuelve la más reciente para
// avisar/previsualizar antes de cotizar de nuevo el mismo vehículo (USA).

const DELIVERED_QUOTE_SELECT = [
  'id, created_at, created_by',
  'auction, fob_or_msrp, crane, transport, commission, documentation',
  'blue_dollar, official_dollar, fees_percent, transfer_percent',
  'computed_fees, computed_transfer_usa, computed_cif',
  'computed_tax_ga, computed_tax_iva, computed_tax_ice, computed_tax_total',
  'computed_policy, computed_total_usd, computed_total_bob, computed_total_usd_blue',
  'participation_guarantee, show_participation_guarantee',
  'hybrid_export_cost, special_usa_account_enabled, special_usa_account, constants_snapshot',
  'import_source, china_snapshot, catalog_vehicle_id',
  'status, kind, reference_url, title',
  'invoice_number, invoice_url, invoice_amount_usd, invoice_date',
  'exchange_mode, show_bob',
  'vehicle:vehicles(id, name, lot, year, image_url, image_url_2, image_url_3, image_url_4, image_url_5, source_url, auction_date, auction_end_at, yard_time_zone, color, mileage, transmission, engine_type, cylinders, drivetrain, fuel_type, primary_damage, secondary_damage, has_key, run_and_drive, title_code)',
  'lead:leads_safe(id, full_name)',
  'creator:profiles!quotes_created_by_fkey(handle, full_name)',
].join(', ')

export async function getDeliveredQuoteForVehicle(
  vehicleId: string,
): Promise<QuoteWithLinks | null> {
  const clean = vehicleId.trim()
  if (!clean) {
    return null
  }
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('quotes')
    .select(DELIVERED_QUOTE_SELECT)
    .eq('vehicle_id', clean)
    // .eq("kind", "final")
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error || !data) {
    return null
  }
  return data as unknown as QuoteWithLinks
}

// ── Search leads ────────────────────────────────────────────────────────────

const LEAD_PAGE = 30

export async function searchLeads(
  query: string,
  offset = 0,
): Promise<{ leads: Pick<LeadSafe, 'id' | 'full_name'>[]; hasMore: boolean }> {
  const supabase = await createClient()
  let q = supabase
    .from('leads_safe')
    .select('id, full_name')
    .order('full_name')
    .range(offset, offset + LEAD_PAGE - 1)
  if (query.trim()) {
    q = q.ilike('full_name', `%${query.trim()}%`)
  }
  const { data, error } = await q
  if (error) {
    return { leads: [], hasMore: false }
  }
  const leads = data ?? []
  return { leads, hasMore: leads.length === LEAD_PAGE }
}

// ── Search vehicles by name or lot ─────────────────────────────────────────

export async function searchVehicles(query: string): Promise<{
  vehicles: Pick<Vehicle, 'id' | 'lot' | 'name' | 'image_url'>[]
}> {
  const clean = query.trim()
  if (clean.length < 2) {
    return { vehicles: [] }
  }
  const supabase = await createClient()
  const { data } = await supabase
    .from('vehicles')
    .select('id, lot, name, image_url')
    .is('deleted_at', null)
    .or(`name.ilike.%${clean}%,lot.ilike.%${clean}%`)
    .order('name')
    .limit(5)
  return { vehicles: data ?? [] }
}

// ── Lookup vehicle by lot ───────────────────────────────────────────────────

export async function lookupVehicleByLot(lot: string): Promise<{
  vehicle: Pick<Vehicle, 'id' | 'lot' | 'name' | 'image_url'> | null
  error?: string
}> {
  const clean = lot.trim()
  if (!clean) {
    return { vehicle: null }
  }
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('vehicles')
    .select('id, lot, name, image_url')
    .eq('lot', clean)
    .is('deleted_at', null)
    .maybeSingle()
  if (error) {
    return { vehicle: null, error: error.message }
  }
  return { vehicle: data }
}

// ── Create vehicle from scraped data (legacy / vehicle wizard) ──────────────

export async function createVehicleFromScrapedData(
  lot: string,
  scraped: CopartScrapedData,
  sourceUrl?: string,
): Promise<{ id?: string; error?: string }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { data, error } = await supabase
    .from('vehicles')
    .insert({
      lot: lot.trim(),
      name: scraped.name ?? '',
      year: scraped.year ?? null,
      color: scraped.color ?? null,
      transmission: scraped.transmission ?? null,
      mileage: scraped.mileage ?? null,
      location: scraped.location ?? null,
      engine_type: scraped.engine_type ?? null,
      drivetrain: scraped.drivetrain ?? null,
      fuel_type: normFuel(scraped.fuel_type ?? null),
      title_code: scraped.title_code ?? null,
      run_and_drive: scraped.run_and_drive ?? null,
      image_url: scraped.images?.[0] ?? null,
      image_url_2: scraped.images?.[1] ?? null,
      image_url_3: scraped.images?.[2] ?? null,
      image_url_4: scraped.images?.[3] ?? null,
      image_url_5: scraped.images?.[4] ?? null,
      auction_date: scraped.auction_date ?? null,
      auction_end_at: scraped.auction_end_at ?? null,
      sale_status: (scraped.sale_status ?? 'UNKNOWN') as never,
      sale_flags: scraped.sale_flags ?? [],
      buy_now_price: scraped.buy_now_price ?? null,
      estimated_retail_value: scraped.estimated_retail_value ?? null,
      primary_damage: scraped.primary_damage ?? null,
      secondary_damage: scraped.secondary_damage ?? null,
      cylinders: scraped.cylinders ?? null,
      has_key: scraped.has_key ?? null,
      vehicle_type: scraped.vehicle_type ?? null,
      body_style: scraped.body_style ?? null,
      source_url: sourceUrl ?? null,
      created_by: user.id,
    })
    .select('id')
    .single()

  if (error) {
    return { error: error.message }
  }
  return { id: data.id }
}

// ── Fetch vehicle for editing in the quote wizard ──────────────────────────

export async function fetchVehicleById(id: string): Promise<{
  error?: string
  lot?: string | undefined
  name?: string | undefined
  year?: string | undefined
  transmission?: string | undefined
  color?: string | undefined
  mileage?: string | undefined
  location?: string | undefined
  engine_type?: string | undefined
  cylinders?: string | undefined
  drivetrain?: string | undefined
  fuel_type?: string | undefined
  has_key?: string | undefined
  title_code?: string | undefined
  run_and_drive?: string | undefined
  price?: string | undefined
  buy_now_price?: string | undefined
  estimated_retail_value?: string | undefined
  primary_damage?: string | undefined
  secondary_damage?: string | undefined
  vehicle_type?: string | undefined
  body_style?: string | undefined
  image_url?: string | undefined
  image_url_2?: string | undefined
  image_url_3?: string | undefined
  image_url_4?: string | undefined
  image_url_5?: string | undefined
  source_url?: string | undefined
  auction_date?: string | undefined
  auction_end_at?: string | undefined
  auction_note?: string | undefined
  sale_status?: string | undefined
  sale_flags?: string[] | undefined
}> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('vehicles')
    .select(
      'lot, name, year, transmission, color, mileage, location, engine_type, cylinders, drivetrain, fuel_type, has_key, title_code, run_and_drive, price, buy_now_price, estimated_retail_value, primary_damage, secondary_damage, vehicle_type, body_style, image_url, image_url_2, image_url_3, image_url_4, image_url_5, source_url, auction_date, auction_end_at, auction_note, sale_status, sale_flags',
    )
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle()
  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return { error: 'Vehículo no encontrado.' }
  }
  return {
    lot: data.lot,
    name: data.name,
    year: data.year != null ? String(data.year) : undefined,
    transmission: data.transmission ?? undefined,
    color: data.color ?? undefined,
    mileage: data.mileage != null ? String(data.mileage) : undefined,
    location: data.location ?? undefined,
    engine_type: data.engine_type ?? undefined,
    cylinders: data.cylinders ?? undefined,
    drivetrain: data.drivetrain ?? undefined,
    fuel_type: data.fuel_type ?? undefined,
    has_key: data.has_key != null ? String(data.has_key) : undefined,
    title_code: data.title_code ?? undefined,
    run_and_drive:
      data.run_and_drive != null ? String(data.run_and_drive) : undefined,
    buy_now_price:
      data.buy_now_price != null ? String(data.buy_now_price) : undefined,
    estimated_retail_value:
      data.estimated_retail_value != null
        ? String(data.estimated_retail_value)
        : undefined,
    primary_damage: data.primary_damage ?? undefined,
    secondary_damage: data.secondary_damage ?? undefined,
    vehicle_type: data.vehicle_type ?? undefined,
    body_style: data.body_style ?? undefined,
    image_url: data.image_url ?? undefined,
    image_url_2: data.image_url_2 ?? undefined,
    image_url_3: data.image_url_3 ?? undefined,
    image_url_4: data.image_url_4 ?? undefined,
    image_url_5: data.image_url_5 ?? undefined,
    source_url: data.source_url ?? undefined,
    auction_date: data.auction_date ?? undefined,
    auction_end_at: data.auction_end_at ?? undefined,
    auction_note: data.auction_note ?? undefined,
    sale_status: data.sale_status ?? undefined,
    sale_flags: data.sale_flags ?? undefined,
  }
}

// ── Update vehicle from form data (quote wizard edit modal) ─────────────────

export async function updateVehicleFromForm(
  id: string,
  formData: FormData,
): Promise<{ error?: string }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const fd = (key: string) => {
    const v = formData.get(key)
    return typeof v === 'string' && v.trim() ? v.trim() : null
  }
  const fdNum = (key: string) => {
    const v = fd(key)
    if (!v) {
      return null
    }
    const n = Number(v)
    return isFinite(n) ? n : null
  }

  const lot = fd('lot')
  const name = fd('name')
  if (!lot) {
    return { error: 'El lote es obligatorio.' }
  }
  if (!name) {
    return { error: 'El nombre es obligatorio.' }
  }

  const rad = fd('run_and_drive')
  const runAndDrive = rad === 'true' ? true : rad === 'false' ? false : null

  const hkRaw = fd('has_key')
  const hasKey = hkRaw === 'true' ? true : hkRaw === 'false' ? false : null

  const { error } = await supabase
    .from('vehicles')
    .update({
      lot,
      name,
      year: fdNum('year'),
      color: fd('color'),
      transmission: fd('transmission') as
        'automatic' | 'manual' | 'cvt' | 'other' | null,
      mileage: fdNum('mileage'),
      location: fd('location'),
      engine_type: fd('engine_type'),
      cylinders: fd('cylinders'),
      drivetrain: fd('drivetrain'),
      fuel_type: normFuel(fd('fuel_type')),
      has_key: hasKey,
      title_code: fd('title_code'),
      run_and_drive: runAndDrive,
      image_url: fd('image_url'),
      image_url_2: fd('image_url_2'),
      image_url_3: fd('image_url_3'),
      image_url_4: fd('image_url_4'),
      image_url_5: fd('image_url_5'),
      source_url: fd('source_url'),
      auction_date: fd('auction_date'),
      auction_end_at: fd('auction_end_at'),
      auction_note: fd('auction_note'),
      sale_status: (fd('sale_status') ?? 'UNKNOWN') as never,
      sale_flags: readSaleFlags(formData),
      buy_now_price: fdNum('buy_now_price'),
      estimated_retail_value: fdNum('estimated_retail_value'),
      primary_damage: fd('primary_damage'),
      secondary_damage: fd('secondary_damage'),
      vehicle_type: fd('vehicle_type'),
      body_style: fd('body_style'),
      updated_by: user.id,
    })
    .eq('id', id)

  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/vehiculos/${id}`)
  return {}
}

// ── Create vehicle from form data (quote wizard modal) ──────────────────────

export async function createVehicleFromForm(
  formData: FormData,
  sourceUrl?: string,
): Promise<{ id?: string; error?: string }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const fd = (key: string) => {
    const v = formData.get(key)
    return typeof v === 'string' && v.trim() ? v.trim() : null
  }
  const fdNum = (key: string) => {
    const v = fd(key)
    if (!v) {
      return null
    }
    const n = Number(v)
    return isFinite(n) ? n : null
  }

  const lot = fd('lot')
  const name = fd('name')
  if (!lot) {
    return { error: 'El lote es obligatorio.' }
  }
  if (!name) {
    return { error: 'El nombre es obligatorio.' }
  }

  const rad = fd('run_and_drive')
  const runAndDrive = rad === 'true' ? true : rad === 'false' ? false : null

  const hkRaw = fd('has_key')
  const hasKey = hkRaw === 'true' ? true : hkRaw === 'false' ? false : null

  const { data, error } = await supabase
    .from('vehicles')
    .insert({
      lot,
      name,
      year: fdNum('year'),
      color: fd('color'),
      transmission: fd('transmission') as
        'automatic' | 'manual' | 'cvt' | 'other' | null,
      mileage: fdNum('mileage'),
      location: fd('location'),
      engine_type: fd('engine_type'),
      cylinders: fd('cylinders'),
      drivetrain: fd('drivetrain'),
      fuel_type: normFuel(fd('fuel_type')),
      has_key: hasKey,
      title_code: fd('title_code'),
      run_and_drive: runAndDrive,
      image_url: fd('image_url'),
      image_url_2: fd('image_url_2'),
      image_url_3: fd('image_url_3'),
      image_url_4: fd('image_url_4'),
      image_url_5: fd('image_url_5'),
      auction_date: fd('auction_date'),
      auction_end_at: fd('auction_end_at'),
      auction_note: fd('auction_note'),
      sale_status: (fd('sale_status') ?? 'UNKNOWN') as never,
      sale_flags: readSaleFlags(formData),
      buy_now_price: fdNum('buy_now_price'),
      estimated_retail_value: fdNum('estimated_retail_value'),
      primary_damage: fd('primary_damage'),
      secondary_damage: fd('secondary_damage'),
      vehicle_type: fd('vehicle_type'),
      body_style: fd('body_style'),
      source_url: fd('source_url') ?? sourceUrl ?? null,
      created_by: user.id,
    })
    .select('id')
    .single()

  if (error) {
    return { error: error.message }
  }
  return { id: data.id }
}
