'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import { normFuel } from '@/features/vehiculos/lib/vehicle-fields'
import {
  findSourceUrlMatch,
  normalizedVinOrNull,
} from '@/features/vehiculos/lib/duplicate-detection'
import { detectPlatformFromUrl } from '@/features/vehiculos/lib/vehicle-auction/platform'
import { recalculateUsaVehiclePublicPrice } from '@/features/cotizaciones/public-price-actions'
import type { Vehicle, AuctionPlatform } from '@/types/database'

// ── Helpers ─────────────────────────────────────────────────────────────────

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

// ── Lookup vehicle by lot ───────────────────────────────────────────────────

/**
 * Lo que las tres funciones de lookup devuelven: lo justo para pintar la
 * ficha mínima de un vehículo ya guardado, más la columna de subasta que el
 * importador necesita para avisar de que seleccionarlo sería un error (su
 * remate ya pasó). No es la fila entera a propósito.
 *
 * `sale_status` estaba acá y se sacó (2026-09-02): se traía solo para la
 * mitad "o ya figura vendido" de ese aviso, que se eliminó por no tener
 * evidencia que la sostenga (ver `lib/auction-state.ts` y el bloque de
 * campos sin mapear de `lib/vehicle-auction/parse.ts`). La columna sigue
 * existiendo, editándose a mano y filtrándose en el inventario — lo que se
 * fue es leerla acá.
 */
export type LookupVehicle = Pick<
  Vehicle,
  'id' | 'lot' | 'name' | 'image_url' | 'auction_end_at'
>

const LOOKUP_COLUMNS = 'id, lot, name, image_url, auction_end_at'

// `lot` por sí solo no es único entre plataformas (índice único real es
// (platform, lot), ver migración 20260901080000_vehicles_platform.sql). Si
// el caller conoce la plataforma (URL pegada resuelta con
// `detectPlatformFromUrl`), pasarla acota la búsqueda y evita el falso
// positivo de devolver el vehículo de la otra plataforma. Sin plataforma
// (lote suelto, sin URL) sigue siendo ambiguo — no hay forma honesta de
// resolverlo sin esa evidencia.
export async function lookupVehicleByLot(
  lot: string,
  platform?: AuctionPlatform,
): Promise<{ vehicle: LookupVehicle | null; error?: string }> {
  const clean = lot.trim()
  if (!clean) {
    return { vehicle: null }
  }
  const supabase = await createClient()
  let query = supabase
    .from('vehicles')
    .select(LOOKUP_COLUMNS)
    .eq('lot', clean)
    .is('deleted_at', null)
  if (platform) {
    query = query.eq('platform', platform)
  }
  const { data, error } = await query.maybeSingle()
  if (error) {
    return { vehicle: null, error: error.message }
  }
  return { vehicle: data }
}

// ── Lookup vehicle by pasted URL (capa 1 de duplicados) ─────────────────────

/**
 * Busca un vehículo ya guardado cuya `source_url` apunte al mismo listado
 * que `sourceUrl` (mismo host+path, ignorando parámetros de tracking — ver
 * `sameAuctionListing`). Es el fallback que arregla la detección de
 * duplicados para IAAI: su URL trae el itemID interno, no el `lot_number`
 * que apibara devuelve y que se guarda en `vehicles.lot`, así que
 * `lookupVehicleByLot` nunca encuentra coincidencias ahí. Para Copart el
 * lote sigue siendo el chequeo primario (sin cambios) — este es solo el
 * segundo intento cuando el lote no encontró nada.
 */
export async function lookupVehicleBySourceUrl(
  sourceUrl: string,
): Promise<{ vehicle: LookupVehicle | null; error?: string }> {
  let host: string
  try {
    host = new URL(sourceUrl).hostname.replace(/^www\./, '').toLowerCase()
  } catch {
    return { vehicle: null }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('vehicles')
    .select(`${LOOKUP_COLUMNS}, source_url`)
    .ilike('source_url', `%${host}%`)
    .is('deleted_at', null)
  if (error) {
    return { vehicle: null, error: error.message }
  }

  const match = findSourceUrlMatch(sourceUrl, data ?? [])
  return {
    vehicle: match
      ? {
          id: match.id,
          lot: match.lot,
          name: match.name,
          image_url: match.image_url,
          auction_end_at: match.auction_end_at,
        }
      : null,
  }
}

// ── Lookup vehicle by VIN (capa 2 de duplicados) ─────────────────────────────

/**
 * Busca un vehículo ya guardado con el mismo VIN — la identidad real del
 * vehículo, agnóstica a plataforma/lote. Es la única capa que agarra el
 * mismo auto pegado desde Copart y desde IAAI (URLs de host distinto, que
 * `lookupVehicleBySourceUrl` correctamente NO cruza). Avisa, no bloquea: el
 * caller decide qué hacer con el resultado, esta función solo informa.
 *
 * `vehicles.vin` no tiene constraint de unicidad (texto libre, columna
 * comentada así en el schema) — la garantía de "VIN vacío nunca es
 * duplicado" vive en `normalizedVinOrNull`, no acá: si da `null`, esta
 * función NUNCA consulta la BD (evita comparar dos vehículos sin VIN).
 */
export async function lookupVehicleByVin(
  vin: string | null | undefined,
): Promise<{ vehicle: LookupVehicle | null; error?: string }> {
  const clean = normalizedVinOrNull(vin)
  if (!clean) {
    return { vehicle: null }
  }
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('vehicles')
    .select(LOOKUP_COLUMNS)
    .eq('vin', clean)
    .is('deleted_at', null)
    .maybeSingle()
  if (error) {
    return { vehicle: null, error: error.message }
  }
  return { vehicle: data }
}

// ── Fetch vehicle for editing in the quote wizard ──────────────────────────

export async function fetchVehicleById(id: string): Promise<{
  error?: string
  lot?: string | undefined
  name?: string | undefined
  vin?: string | undefined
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
      'lot, name, vin, year, transmission, color, mileage, location, engine_type, cylinders, drivetrain, fuel_type, has_key, title_code, run_and_drive, buy_now_price, estimated_retail_value, primary_damage, secondary_damage, vehicle_type, body_style, image_url, image_url_2, image_url_3, image_url_4, image_url_5, source_url, auction_date, auction_end_at, auction_note, sale_status, sale_flags',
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
    vin: data.vin ?? undefined,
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
  const user = await getSessionUser(supabase)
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

  const sourceUrlValue = fd('source_url')

  const { data, error } = await supabase
    .from('vehicles')
    .update({
      lot,
      name,
      vin: fd('vin'),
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
      source_url: sourceUrlValue,
      platform: detectPlatformFromUrl(sourceUrlValue),
      auction_date: fd('auction_date'),
      auction_end_at: fd('auction_end_at'),
      yard_time_zone: fd('yard_time_zone'),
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
    .is('deleted_at', null)
    .select('id')
    .maybeSingle()

  if (error) {
    if (error.code === '23505') {
      return {
        error:
          'Ya existe otro vehículo con ese lote y esa plataforma. Revisá el lote antes de guardar.',
      }
    }
    return { error: error.message }
  }
  if (!data) {
    return {
      error:
        'Este vehículo fue eliminado del inventario y ya no se puede actualizar.',
    }
  }
  await recalculateUsaVehiclePublicPrice(id)
  revalidatePath(`/vehiculos/usa/${id}`)
  // El listado también: ahora que nadie navega, la fila detrás del drawer
  // tiene que reflejar el cambio.
  revalidatePath('/vehiculos')
  return {}
}

// ── Create vehicle from form data (quote wizard modal) ──────────────────────

export async function createVehicleFromForm(
  formData: FormData,
  sourceUrl?: string,
): Promise<{ id?: string; error?: string }> {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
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

  const sourceUrlValue = fd('source_url') ?? sourceUrl ?? null

  const { data, error } = await supabase
    .from('vehicles')
    .insert({
      lot,
      name,
      vin: fd('vin'),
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
      yard_time_zone: fd('yard_time_zone'),
      auction_note: fd('auction_note'),
      sale_status: (fd('sale_status') ?? 'UNKNOWN') as never,
      sale_flags: readSaleFlags(formData),
      buy_now_price: fdNum('buy_now_price'),
      estimated_retail_value: fdNum('estimated_retail_value'),
      primary_damage: fd('primary_damage'),
      secondary_damage: fd('secondary_damage'),
      vehicle_type: fd('vehicle_type'),
      body_style: fd('body_style'),
      source_url: sourceUrlValue,
      platform: detectPlatformFromUrl(sourceUrlValue),
      created_by: user.id,
    })
    .select('id')
    .single()

  if (error) {
    if (error.code === '23505') {
      return {
        error:
          'Ya existe un vehículo con ese lote y esa plataforma. Buscalo y actualizalo en vez de crear uno nuevo.',
      }
    }
    return { error: error.message }
  }
  await recalculateUsaVehiclePublicPrice(data.id)
  return { id: data.id }
}
