'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import { normFuel } from '@/features/vehiculos/lib/vehicle-fields'
import {
  normalizedVinOrNull,
  pickOldest,
  pickSourceKeyMatch,
} from '@/features/vehiculos/lib/duplicate-detection'
import { sourceKeyFromUrl } from '@/features/vehiculos/lib/source-key'
import { detectPlatformFromUrl } from '@/features/vehiculos/lib/vehicle-auction/platform'
import {
  classifyUpdateError,
  updateBlockFor,
  type UpdateActor,
} from '@/features/vehiculos/lib/update-failure'
import {
  explainZeroRowUpdate,
  getUpdateActor,
  readVehicleUpdateAccess,
} from '@/features/vehiculos/queries/vehicle-update-access'
import { getVehiclePhaseGuards } from '@/features/logistica/queries/vehicle-transport'
import type { VehicleFormDefaults } from '@/features/vehiculos/components/vehicle-form/types'
import type { PhaseLock } from '@/lib/phase-lock'
import { recalculateUsaVehiclePublicPrice } from '@/features/cotizaciones/public-price-actions'
import type {
  UpdateVehicleResult,
  VehicleUpdateAccess,
  VehicleUpdateBlock,
} from '@/features/vehiculos/types'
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
> & {
  /**
   * Por qué la base NO le va a dejar a quien consulta actualizar este vehículo
   * (lo cargó otro asesor, o su cuenta está bloqueada). Lo calcula el servidor
   * con la misma regla de la policy `"vehicles: editar"`, así el panel del
   * cotizador no ofrece «Actualizar» a quien va a recibir un rechazo.
   */
  updateBlock?: VehicleUpdateBlock
  /** La fila no tiene `platform` (legada o de alta manual): el índice único no la protege. */
  platformUnknown?: true
  /**
   * Cuántas filas vivas MÁS coinciden con la misma búsqueda (mismo listado, mismo
   * VIN) además de ésta. La lookup elige una y lo dice: callar que había otras es
   * lo que dejaba crecer los duplicados. Ausente si es la única.
   */
  extraMatches?: number
}

const LOOKUP_COLUMNS =
  'id, lot, name, image_url, auction_end_at, created_by, platform, created_at'

/**
 * Cuántos candidatos se traen para elegir entre varios. Muy por encima de
 * cualquier caso real (dos, tres filas del mismo listado); el total EXACTO viaja
 * aparte (`count: 'exact'`), así que pasarse de la cota se dice, no se trunca.
 */
const CANDIDATE_LIMIT = 20

type LookupRow = Pick<
  Vehicle,
  | 'id'
  | 'lot'
  | 'name'
  | 'image_url'
  | 'auction_end_at'
  | 'created_by'
  | 'platform'
  | 'created_at'
>

/** La fila de la base → lo que viaja al cliente (sin `created_by`, `platform` ni `created_at`). */
function toLookupVehicle(
  row: LookupRow,
  actor: UpdateActor | null,
  extraMatches = 0,
): LookupVehicle {
  const block = actor ? updateBlockFor(actor, row.created_by) : undefined
  return {
    id: row.id,
    lot: row.lot,
    name: row.name,
    image_url: row.image_url,
    auction_end_at: row.auction_end_at,
    ...(block ? { updateBlock: block } : {}),
    ...(row.platform == null ? { platformUnknown: true as const } : {}),
    ...(extraMatches > 0 ? { extraMatches } : {}),
  }
}

interface LookupResult {
  vehicle: LookupVehicle | null
  /** Dos vehículos vivos con ese lote y no hay forma de elegir sin la URL. */
  ambiguous?: true
  error?: string
}

// `lot` es el número que la subasta llama «lote»: en Copart el de la URL; en IAAI el
// `lot_number` (Stock #) que devuelve apibara, que NO es el itemID de
// `/VehicleDetail/<id>`. Buscar un itemID acá encuentra otro vehículo o ninguno:
// con una URL de IAAI se busca por clave de origen (`lookupVehicleBySourceUrl`), y
// al lote se llega solo desde `auctionLotOf` (source-key.ts).
//
// `lot` por sí solo no es único entre plataformas (índice único real es
// (platform, lot), ver migración 20260901080000_vehicles_platform.sql). Si
// el caller conoce la plataforma (URL pegada resuelta con
// `detectPlatformFromUrl`), pasarla acota la búsqueda y evita el falso
// positivo de devolver el vehículo de la otra plataforma.
//
// Sin plataforma (lote suelto, sin URL) puede haber dos filas vivas, una de
// Copart y otra de IAAI: antes el `.maybeSingle()` fallaba y el panel decía
// «no se pudo comprobar», sin salida. Ahora se devuelve `ambiguous` y el panel
// pide la URL, que es justamente lo que lo desambigua.
//
// Con plataforma, además de la fila exacta se mira la que no tiene
// plataforma (legada o de alta manual): el índice no la protege (NULL no choca
// con NULL) y, filtrando sólo por `platform = X`, era invisible: el alta creaba
// un duplicado en silencio.
export async function lookupVehicleByLot(
  lot: string,
  platform?: AuctionPlatform,
): Promise<LookupResult> {
  const clean = lot.trim()
  if (!clean) {
    return { vehicle: null }
  }
  const supabase = await createClient()
  const actor = await getUpdateActor()

  const base = () =>
    supabase
      .from('vehicles')
      .select(LOOKUP_COLUMNS)
      .eq('lot', clean)
      .is('deleted_at', null)

  if (platform) {
    // El índice único (platform, lot) garantiza a lo sumo una fila exacta.
    const exact = await base().eq('platform', platform).maybeSingle()
    if (exact.error) {
      return { vehicle: null, error: exact.error.message }
    }
    if (exact.data) {
      return { vehicle: toLookupVehicle(exact.data, actor) }
    }
    const legacy = await base().is('platform', null).limit(2)
    if (legacy.error) {
      return { vehicle: null, error: legacy.error.message }
    }
    const rows = legacy.data ?? []
    if (rows.length > 1) {
      return { vehicle: null, ambiguous: true }
    }
    return { vehicle: rows[0] ? toLookupVehicle(rows[0], actor) : null }
  }

  const { data, error } = await base().limit(2)
  if (error) {
    return { vehicle: null, error: error.message }
  }
  const rows = data ?? []
  if (rows.length > 1) {
    return { vehicle: null, ambiguous: true }
  }
  return { vehicle: rows[0] ? toLookupVehicle(rows[0], actor) : null }
}

// ── Lookup vehicle by pasted URL (capa 1 de duplicados) ─────────────────────

/**
 * Busca un vehículo ya guardado del MISMO LISTADO que `sourceUrl`: igualdad
 * exacta sobre `vehicles.source_key` (`copart:<lote>` / `iaai:<itemID>`, que la
 * base deriva de `source_url` con un trigger y sostiene con un índice). Tolera
 * http/https, www, query, slug y el sufijo `~US`. Arregla IAAI, cuya URL trae el
 * itemID y no el `lot_number` que se guarda en `vehicles.lot`, así que
 * `lookupVehicleByLot` nunca encuentra coincidencias ahí.
 *
 * Antes era un `ILIKE '%host%'` sobre toda la tabla que PostgREST cortaba en
 * 1000 filas sin avisar (con 50.000 vehículos encontraba 3 % de los existentes).
 * Si hay más de una fila viva del mismo listado devuelve una (`pickSourceKeyMatch`)
 * y `extraMatches` dice cuántas más: no se calla ni se trunca.
 */
export async function lookupVehicleBySourceUrl(
  sourceUrl: string,
): Promise<{ vehicle: LookupVehicle | null; error?: string }> {
  const key = sourceKeyFromUrl(sourceUrl)
  if (!key) {
    return { vehicle: null }
  }

  const supabase = await createClient()
  const [actor, { data, count, error }] = await Promise.all([
    getUpdateActor(),
    supabase
      .from('vehicles')
      .select(LOOKUP_COLUMNS, { count: 'exact' })
      .eq('source_key', key)
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(CANDIDATE_LIMIT),
  ])
  if (error) {
    return { vehicle: null, error: error.message }
  }

  const rows = data ?? []
  const match = pickSourceKeyMatch(key, rows)
  return {
    vehicle: match
      ? toLookupVehicle(match, actor, (count ?? rows.length) - 1)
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
  const [actor, { data, count, error }] = await Promise.all([
    getUpdateActor(),
    // Sin `.maybeSingle()`: un VIN puede estar en dos filas vivas (un relistado
    // es justamente eso) y `.maybeSingle()` falla con 2, que es cuando el aviso
    // más hace falta. Se elige la más antigua y `extraMatches` dice cuántas más.
    supabase
      .from('vehicles')
      .select(LOOKUP_COLUMNS, { count: 'exact' })
      .eq('vin', clean)
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(CANDIDATE_LIMIT),
  ])
  if (error) {
    return { vehicle: null, error: error.message }
  }
  const rows = data ?? []
  const match = pickOldest(rows)
  return {
    vehicle: match
      ? toLookupVehicle(match, actor, (count ?? rows.length) - 1)
      : null,
  }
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
  yard_time_zone?: string | undefined
  sale_status?: string | undefined
  sale_flags?: string[] | undefined
}> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('vehicles')
    .select(
      'lot, name, vin, year, transmission, color, mileage, location, engine_type, cylinders, drivetrain, fuel_type, has_key, title_code, run_and_drive, buy_now_price, estimated_retail_value, primary_damage, secondary_damage, vehicle_type, body_style, image_url, image_url_2, image_url_3, image_url_4, image_url_5, source_url, auction_date, auction_end_at, auction_note, yard_time_zone, sale_status, sale_flags',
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
    yard_time_zone: data.yard_time_zone ?? undefined,
    sale_status: data.sale_status ?? undefined,
    sale_flags: data.sale_flags ?? undefined,
  }
}

// ── Lo guardado, para mezclar un scrape encima ──────────────────────────────

/**
 * Lo que el modal de «Actualizar» necesita para MEZCLAR el scrape sobre el vehículo
 * en vez de pisarlo (`lib/scrape-merge.ts`): la fila guardada como valores de
 * formulario y lo que su fase actual pide como bloqueante (para avisar de un cambio
 * de VIN antes de guardar). Si la lectura falla devuelve `error`: quien llama NO
 * abre el modal, porque sin lo guardado el formulario nacería del scrape solo y el
 * `UPDATE` borraría todo lo que el scrape no trae.
 */
export async function getVehicleForScrapeUpdate(
  vehicleId: string,
): Promise<
  | { error: string }
  | { stored: VehicleFormDefaults; phaseLock: PhaseLock | null }
> {
  const [stored, guards] = await Promise.all([
    fetchVehicleById(vehicleId),
    getVehiclePhaseGuards(vehicleId),
  ])
  if (stored.error) {
    return { error: stored.error }
  }
  return {
    stored: stored as VehicleFormDefaults,
    phaseLock: guards.phaseLock,
  }
}

// ── ¿Puede esta sesión actualizar el vehículo? (lápiz del cotizador) ────────

export async function getVehicleUpdateAccess(
  vehicleId: string,
): Promise<VehicleUpdateAccess> {
  return readVehicleUpdateAccess(vehicleId)
}

// ── Update vehicle from form data (quote wizard edit modal) ─────────────────

export async function updateVehicleFromForm(
  id: string,
  formData: FormData,
  platformHint?: AuctionPlatform,
): Promise<UpdateVehicleResult> {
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
  // La plataforma sale de la URL; sin URL, de la pista del scrape. Si ninguna
  // la deduce NO se escribe: antes un `null` borraba la plataforma conocida y
  // con ella la protección del índice único (NULL no choca con NULL).
  const platform = detectPlatformFromUrl(sourceUrlValue) ?? platformHint ?? null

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
      ...(platform ? { platform } : {}),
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
    const reason = classifyUpdateError(error)
    if (reason === 'duplicate_lot') {
      return {
        reason,
        error:
          'Ya existe otro vehículo con ese lote y esa plataforma. Revisá el lote antes de guardar.',
      }
    }
    // El resto (incluido H2: el mensaje ya nombra la fase y el requisito) se
    // muestra tal cual lo dijo la base.
    return { error: error.message, ...(reason ? { reason } : {}) }
  }
  if (!data) {
    // 0 filas sin error: la RLS no avisa. Papelera, otro dueño y perfil
    // bloqueado dan lo mismo; se relee para decir cuál es.
    return explainZeroRowUpdate(id)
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
  platformHint?: AuctionPlatform,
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
      // Sin URL, la plataforma que resolvió el scrape: un lote suelto sin
      // plataforma queda fuera del índice único y duplica en silencio.
      platform: detectPlatformFromUrl(sourceUrlValue) ?? platformHint ?? null,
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
