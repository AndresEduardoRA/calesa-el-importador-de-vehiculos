'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { checkAdminOrOwner } from '@/features/auth/lib/auth'
import { officeVehicleDeleteGate } from '@/features/catalogo/lib/office-delete-gate'
import { getOfficeVehicleQuoteFlags } from '@/features/cotizaciones/queries/sold-vehicles'
import {
  OFFICE_BUCKET,
  officePathFromPublicUrl,
} from '@/features/catalogo/lib/office-images'
import {
  isOfficeCondition,
  isOfficeStatus,
  type OfficeCondition,
  type OfficeStatus,
} from '@/features/catalogo/types'
import { recalculateOfficeVehiclePublicPrice } from '@/features/cotizaciones/public-price-actions'
import type { CatalogFuelType, TransmissionType } from '@/types/database'

type ServerClient = Awaited<ReturnType<typeof createClient>>

const CATALOGO_PATH = '/vehiculos'

/**
 * Un UPDATE de cero filas sobre un vehículo que el editor tenía abierto: lo
 * borraron o lo mandaron a la papelera entre medio (la RLS lo esconde y el
 * UPDATE no devuelve error, devuelve nada).
 */
const VEHICLE_GONE =
  'El vehículo ya no existe o está en la papelera. Cerrá el detalle e intentá de nuevo.'

/**
 * Payload de escritura. No se deriva de `TablesInsert` tal cual porque tres
 * columnas son `text` con CHECK en la BD (`status`, `condition`) o enums que la
 * UI ofrece acotados: acá se tipan estrechos para que el editor no pueda mandar
 * un valor que la base va a rechazar.
 */
export interface OfficeVehiclePayload {
  brand: string
  title: string
  model: string | null
  year: number | null
  vin: string | null
  plate: string | null
  color: string | null
  description: string | null
  note: string | null
  condition: OfficeCondition | null
  mileage_km: number | null
  transmission: TransmissionType | null
  fuel_type: CatalogFuelType | null
  engine_type: string | null
  drivetrain: string | null
  body_style: string | null
  doors: number | null
  passengers: number | null
  price_usd: number | null
  price_bob: number | null
  min_price_usd: number | null
  is_negotiable: boolean
  accepts_trade_in: boolean
  status: OfficeStatus
  reserved_for_lead_id: string | null
  sold_at: string | null
  sold_price_usd: number | null
  location: string | null
  has_plates: boolean | null
  is_active: boolean
  sort_order: number
  published_at: string | null
  custom_fields: Record<string, string> | null
  source_vehicle_id: string | null
}

/**
 * Valida el payload antes de tocar la BD. Devuelve el motivo, o `null`.
 *
 * Espeja los CHECK de `20260820120000_office_vehicles.sql` — la base sigue
 * siendo la fuente de verdad; esto solo cambia un error de Postgres en inglés
 * por un mensaje que el usuario entiende.
 */
/**
 * Único punto que define qué es un precio válido para `office_vehicles`: lo
 * usa tanto el editor completo (`invalidPayload`, todos los campos) como la
 * edición rápida del precio desde el drawer (`updateOfficeVehiclePrice`, solo
 * `price_usd`/`price_bob`) — mismo criterio, no hay una segunda definición.
 */
function invalidOfficePrices(prices: {
  price_usd?: number | null
  price_bob?: number | null
  min_price_usd?: number | null
  sold_price_usd?: number | null
}): string | null {
  const values = [
    prices.price_usd,
    prices.price_bob,
    prices.min_price_usd,
    prices.sold_price_usd,
  ]
  if (values.some((p) => p != null && p < 0)) {
    return 'Los precios no pueden ser negativos'
  }
  return null
}

function invalidPayload(input: OfficeVehiclePayload): string | null {
  if (!input.brand.trim()) {
    return 'La marca es obligatoria'
  }
  if (!input.title.trim()) {
    return 'El título es obligatorio'
  }
  if (input.year != null && (input.year < 1900 || input.year > 2100)) {
    return 'El año debe estar entre 1900 y 2100'
  }
  if (input.mileage_km != null && input.mileage_km < 0) {
    return 'El kilometraje no puede ser negativo'
  }
  if (input.doors != null && input.doors <= 0) {
    return 'El número de puertas debe ser mayor a cero'
  }
  if (input.passengers != null && input.passengers <= 0) {
    return 'El número de pasajeros debe ser mayor a cero'
  }
  const invalidPrices = invalidOfficePrices(input)
  if (invalidPrices) {
    return invalidPrices
  }
  if (!isOfficeStatus(input.status)) {
    return 'Estado de venta inválido'
  }
  if (input.condition != null && !isOfficeCondition(input.condition)) {
    return 'Condición inválida'
  }
  return null
}

/**
 * Fila lista para insertar/actualizar.
 *
 * `sold_at` se estampa solo al pasar a `sold` sin fecha: un vehículo marcado
 * como vendido sin cuándo deja el dato incompleto y no hay pantalla que lo
 * pida. Nunca se borra ni se pisa una fecha existente.
 */
function toRow(input: OfficeVehiclePayload) {
  const soldAt =
    input.status === 'sold' && !input.sold_at
      ? new Date().toISOString()
      : input.sold_at

  return {
    brand: input.brand.trim(),
    title: input.title.trim(),
    model: input.model,
    year: input.year,
    vin: input.vin,
    plate: input.plate,
    color: input.color,
    description: input.description,
    note: input.note,
    condition: input.condition,
    mileage_km: input.mileage_km,
    transmission: input.transmission,
    fuel_type: input.fuel_type,
    engine_type: input.engine_type,
    drivetrain: input.drivetrain,
    body_style: input.body_style,
    doors: input.doors,
    passengers: input.passengers,
    price_usd: input.price_usd,
    price_bob: input.price_bob,
    min_price_usd: input.min_price_usd,
    is_negotiable: input.is_negotiable,
    accepts_trade_in: input.accepts_trade_in,
    status: input.status,
    reserved_for_lead_id: input.reserved_for_lead_id,
    sold_at: soldAt,
    sold_price_usd: input.sold_price_usd,
    location: input.location,
    has_plates: input.has_plates,
    is_active: input.is_active,
    sort_order: input.sort_order,
    published_at: input.published_at,
    custom_fields: input.custom_fields ?? {},
    source_vehicle_id: input.source_vehicle_id,
  }
}

/**
 * Borrado seguro de huérfanos: elimina del bucket `office` solo los objetos
 * cuyas URLs ya no referencia NINGUNA fila de `office_vehicle_images`.
 *
 * El refcount no es opcional: los objetos se nombran por hash de contenido, así
 * que dos vehículos que subieron la misma foto COMPARTEN el objeto. Borrar al
 * quitar una imagen sin contar antes rompería la ficha del otro. Calco de
 * `cleanupOrphanCatalogObjects` (src/features/cotizaciones/catalog-actions.ts).
 */
async function cleanupOrphanOfficeObjects(
  supabase: ServerClient,
  urls: string[],
) {
  const seen = new Set<string>()
  for (const url of urls) {
    if (!url || seen.has(url)) {
      continue
    }
    seen.add(url)
    const path = officePathFromPublicUrl(url)
    if (!path) {
      continue
    } // URL ajena al bucket o formato desconocido: no tocar.
    const { count } = await supabase
      .from('office_vehicle_images')
      .select('id', { count: 'exact', head: true })
      .eq('url', url)
    if ((count ?? 0) === 0) {
      await supabase.storage.from(OFFICE_BUCKET).remove([path])
    }
  }
}

// El gating por rol aquí es de UX; la seguridad real la aplica RLS.

export async function createOfficeVehicle(input: OfficeVehiclePayload) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const invalid = invalidPayload(input)
  if (invalid) {
    return { error: invalid }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { data, error } = await supabase
    .from('office_vehicles')
    .insert({ ...toRow(input), created_by: user?.id ?? null })
    .select('id')
    .single()
  if (error) {
    return { error: error.message }
  }

  await recalculateOfficeVehiclePublicPrice(data.id)
  revalidatePath(CATALOGO_PATH)
  return { ok: true, id: data.id }
}

export async function updateOfficeVehicle(
  id: string,
  input: OfficeVehiclePayload,
) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const invalid = invalidPayload(input)
  if (invalid) {
    return { error: invalid }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  // `.select()` + comprobar la fila: sobre un vehículo que otro mandó a la
  // papelera con este editor abierto, la RLS devuelve CERO filas y sin error.
  // Sin el chequeo esto respondía «guardado», y el editor seguía con
  // `syncOfficeImages` sobre las fotos de un vehículo escondido.
  const { data, error } = await supabase
    .from('office_vehicles')
    .update({
      ...toRow(input),
      updated_by: user?.id ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('id')
  if (error) {
    return { error: error.message }
  }
  if (!data || data.length === 0) {
    return { error: VEHICLE_GONE }
  }

  await recalculateOfficeVehiclePublicPrice(id)
  revalidatePath(CATALOGO_PATH)
  return { ok: true }
}

/**
 * Edición rápida del precio desde el drawer de detalle: no pide la ficha
 * completa como `updateOfficeVehicle` (que además deriva `sold_at` de
 * `status` y hace `.trim()` de `brand`/`title` — no tiene sentido partirlo),
 * así que es una acción angosta propia, acotada a las dos columnas de precio,
 * pero reusando `invalidOfficePrices` — la misma definición de "precio
 * válido" que usa el editor completo, no una nueva.
 */
export async function updateOfficeVehiclePrice(
  id: string,
  input: { price_usd: number | null; price_bob: number | null },
) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const invalid = invalidOfficePrices(input)
  if (invalid) {
    return { error: invalid }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { data, error } = await supabase
    .from('office_vehicles')
    .update({
      price_usd: input.price_usd,
      price_bob: input.price_bob,
      updated_by: user?.id ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('id')
  if (error) {
    return { error: error.message }
  }
  if (!data || data.length === 0) {
    return { error: VEHICLE_GONE }
  }

  await recalculateOfficeVehiclePublicPrice(id)
  revalidatePath(CATALOGO_PATH)
  return { ok: true }
}

/**
 * Borrado DURO, con limpieza de bucket.
 *
 * Las URLs se leen ANTES del delete: el FK de `office_vehicle_images` es
 * ON DELETE CASCADE, así que después ya no hay a quién preguntarle qué objetos
 * tenía este vehículo. El refcount corre DESPUÉS, cuando las filas ya no
 * existen y por lo tanto cuenta 0 para las fotos que solo usaba este.
 */
export async function deleteOfficeVehicle(id: string) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  // `quotes.office_vehicle_id` es `ON DELETE SET NULL`, y ese SET NULL
  // re-evalúa el CHECK `quotes_final_requires_vehicle`: con una `kind='final'`
  // apuntando acá (aunque esté invalidada), el DELETE de abajo revienta con un
  // 23514 crudo. Se corta antes, con un mensaje legible. Único lugar que
  // enforce este gate — cualquier llamador futuro lo hereda gratis.
  const flags = await getOfficeVehicleQuoteFlags([id])
  const gate = officeVehicleDeleteGate(flags.get(id) ?? [])
  if (gate.blocked) {
    return { error: gate.reason }
  }

  const supabase = await createClient()

  const { data: images } = await supabase
    .from('office_vehicle_images')
    .select('url')
    .eq('office_vehicle_id', id)

  const { error } = await supabase.from('office_vehicles').delete().eq('id', id)
  if (error) {
    return { error: error.message }
  }

  if (images && images.length > 0) {
    await cleanupOrphanOfficeObjects(
      supabase,
      images.map((r) => r.url),
    )
  }

  revalidatePath(CATALOGO_PATH)
  return { ok: true }
}

/**
 * Reescribe las imágenes del vehículo con `orderedUrls` como orden final
 * (índice 0 = portada) y limpia del bucket las que dejaron de usarse.
 *
 * "Borrar todo y reinsertar" en vez de un diff: la lista es corta, el orden es
 * el índice del array y así no hace falta un UNIQUE sobre `(vehicle, sort)` que
 * haría fallar cualquier reordenamiento intermedio. Calco de
 * `syncCatalogImages`.
 */
export async function syncOfficeImages(
  vehicleId: string,
  orderedUrls: string[],
) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  // `office_vehicle_images` NO lleva la política de la papelera, a propósito:
  // el refcount de `cleanupOrphanOfficeObjects` tiene que contar las fotos de
  // un vehículo en la papelera (docs/papelera-vehiculos.md §4). Por eso el
  // borrar-y-reinsertar de abajo sí funcionaría sobre un padre escondido: se
  // pregunta por el padre primero, que sí lleva la política.
  const { data: parent } = await supabase
    .from('office_vehicles')
    .select('id')
    .eq('id', vehicleId)
    .maybeSingle()
  if (!parent) {
    return { error: VEHICLE_GONE }
  }

  const { data: current } = await supabase
    .from('office_vehicle_images')
    .select('url')
    .eq('office_vehicle_id', vehicleId)
  const currentUrls = (current ?? []).map((r) => r.url)

  const clean = orderedUrls.filter(Boolean)

  const { error: delErr } = await supabase
    .from('office_vehicle_images')
    .delete()
    .eq('office_vehicle_id', vehicleId)
  if (delErr) {
    return { error: delErr.message }
  }

  if (clean.length > 0) {
    const rows = clean.map((url, idx) => ({
      office_vehicle_id: vehicleId,
      url,
      sort_order: idx,
    }))
    const { error: insErr } = await supabase
      .from('office_vehicle_images')
      .insert(rows)
    if (insErr) {
      return { error: insErr.message }
    }
  }

  const removed = currentUrls.filter((u) => !clean.includes(u))
  if (removed.length > 0) {
    await cleanupOrphanOfficeObjects(supabase, removed)
  }

  revalidatePath(CATALOGO_PATH)
  return { ok: true }
}
