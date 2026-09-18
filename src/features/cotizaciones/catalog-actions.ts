'use server'

import { createClient } from '@/lib/supabase/server'
import { requireRole } from '@/features/auth/lib/auth'
import {
  CATALOG_BUCKET,
  catalogPathFromPublicUrl,
} from '@/features/cotizaciones/lib/catalog-images'
import { recalculateChinaVehiclePublicPrice } from '@/features/cotizaciones/public-price-actions'
import type { CatalogFuelType, TablesInsert } from '@/types/database'

/**
 * Un UPDATE de cero filas sobre un vehículo que el editor tenía abierto: lo
 * borraron o lo mandaron a la papelera entre medio (la RLS lo esconde y el
 * UPDATE no devuelve error, devuelve nada).
 */
const VEHICLE_GONE =
  'El vehículo ya no existe o está en la papelera. Cerrá el detalle e intentá de nuevo.'

type ServerClient = Awaited<ReturnType<typeof createClient>>

/**
 * Borrado seguro de huérfanos: elimina del bucket sólo los objetos que ya no
 * referencia NINGUNA fila. Nunca borra al reemplazar sin verificar. Las URLs
 * de Copart (fuera del bucket) se ignoran.
 *
 * El conteo NO se hace acá: lo hace `storage_object_refcount(bucket, path)`
 * (docs/papelera-vehiculos.md §4.1, capa 3), la única definición de «quién
 * referencia un objeto», compartida con la purga de la papelera. Contarlo con
 * un `.eq('url', …)` desde el cliente de sesión —como se hacía— ataba el
 * refcount a que la policy de lectura de `catalog_vehicle_images` siguiera
 * abierta: el día que alguien le pusiera el filtro de la papelera, contaría 0
 * para una foto que un vehículo escondido todavía usa y la borraría, dejando
 * rota la ficha que se restaura.
 */
async function cleanupOrphanCatalogObjects(
  supabase: ServerClient,
  urls: string[],
) {
  const seen = new Set<string>()
  for (const url of urls) {
    if (!url || seen.has(url)) {
      continue
    }
    seen.add(url)
    const path = catalogPathFromPublicUrl(url)
    if (!path) {
      continue
    } // URL externa (Copart) o formato desconocido: no tocar.
    const { data: refs, error } = await supabase.rpc(
      'storage_object_refcount',
      { p_bucket: CATALOG_BUCKET, p_path: path },
    )
    // Un refcount que no vuelve es un desconocido, y desconocido nunca puede
    // significar «no lo referencia nadie»: ante la duda, el objeto se queda.
    if (error || typeof refs !== 'number') {
      continue
    }
    if (refs === 0) {
      await supabase.storage.from(CATALOG_BUCKET).remove([path])
    }
  }
}

// El gating por rol aquí es de UX; la seguridad real la aplica RLS.

// ── Categorías ──────────────────────────────────────────────────────────────

type CategoryPayload = Pick<
  TablesInsert<'catalog_categories'>,
  'name' | 'description' | 'sort_order' | 'is_active'
>

export async function createCategory(payload: CategoryPayload) {
  const profile = await requireRole('admin', 'owner')
  const supabase = await createClient()

  const { error } = await supabase.from('catalog_categories').insert({
    name: payload.name,
    description: payload.description ?? null,
    sort_order: payload.sort_order ?? 0,
    is_active: payload.is_active ?? true,
    created_by: profile.id,
  })
  if (error) {
    if (error.code === '23505') {
      return { error: `Ya existe una categoría llamada «${payload.name}».` }
    }
    return { error: error.message }
  }
  return { ok: true }
}

export async function updateCategory(
  id: string,
  payload: Partial<CategoryPayload>,
) {
  const profile = await requireRole('admin', 'owner')
  const supabase = await createClient()

  const { error } = await supabase
    .from('catalog_categories')
    .update({
      ...payload,
      updated_by: profile.id,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
  if (error) {
    if (error.code === '23505') {
      return {
        error: `Ya existe una categoría llamada «${payload.name}».`,
      }
    }
    return { error: error.message }
  }
  return { ok: true }
}

export async function deleteCategory(id: string) {
  await requireRole('admin', 'owner')
  const supabase = await createClient()

  const { error } = await supabase
    .from('catalog_categories')
    .delete()
    .eq('id', id)
  if (error) {
    // La FK es RESTRICT: una categoría con vehículos no se puede borrar.
    if (error.code === '23503') {
      return {
        error:
          'No puedes borrar esta categoría porque tiene vehículos. Mueve o elimina primero sus vehículos.',
      }
    }
    return { error: error.message }
  }
  return { ok: true }
}

// ── Vehículos ────────────────────────────────────────────────────────────────

type VehiclePayload = Omit<
  Pick<
    TablesInsert<'catalog_vehicles'>,
    | 'category_id'
    | 'description'
    | 'model'
    | 'fob_usd'
    | 'purchase_price_china'
    | 'dimensions'
    | 'qty_per_40hq'
    | 'condition'
    | 'year'
    | 'fuel_type'
    | 'brand'
    | 'displacement_cc'
    | 'drivetrain'
    | 'transmission'
    | 'body_style'
    | 'mileage_km'
    | 'custom_fields'
    | 'note'
    | 'is_active'
    | 'sort_order'
  >,
  'condition' | 'fuel_type' | 'custom_fields'
> & {
  // condition es `text` libre en la BD; la app solo ofrece estos 2 valores.
  condition?: 'new' | 'used' | null
  fuel_type?: CatalogFuelType | null
  custom_fields?: Record<string, string> | null
}

function invalidCatalogPrices(input: {
  fob_usd?: number | null
  purchase_price_china?: number | null
}): string | null {
  const prices = [input.fob_usd, input.purchase_price_china]
  if (prices.some((p) => p != null && p < 0)) {
    return 'Los precios no pueden ser negativos'
  }
  return null
}

export async function createVehicle(payload: VehiclePayload) {
  const profile = await requireRole('admin', 'owner')

  const invalid = invalidCatalogPrices(payload)
  if (invalid) {
    return { error: invalid }
  }

  const supabase = await createClient()

  const { data, error } = await supabase
    .from('catalog_vehicles')
    .insert({
      category_id: payload.category_id,
      description: payload.description,
      model: payload.model ?? null,
      fob_usd: payload.fob_usd ?? null,
      purchase_price_china: payload.purchase_price_china ?? null,
      dimensions: payload.dimensions ?? null,
      qty_per_40hq: payload.qty_per_40hq ?? null,
      condition: payload.condition ?? null,
      year: payload.year ?? null,
      fuel_type: payload.fuel_type ?? null,
      brand: payload.brand ?? null,
      displacement_cc: payload.displacement_cc ?? null,
      drivetrain: payload.drivetrain ?? null,
      transmission: payload.transmission ?? null,
      body_style: payload.body_style ?? null,
      mileage_km: payload.mileage_km ?? null,
      custom_fields: payload.custom_fields ?? null,
      note: payload.note ?? null,
      is_active: payload.is_active ?? true,
      sort_order: payload.sort_order ?? 0,
      created_by: profile.id,
    })
    .select('id')
    .single()
  if (error) {
    return { error: error.message }
  }
  await recalculateChinaVehiclePublicPrice(data.id)
  return { ok: true, id: data.id }
}

export async function updateVehicle(
  id: string,
  payload: Partial<VehiclePayload>,
) {
  const profile = await requireRole('admin', 'owner')

  const invalid = invalidCatalogPrices(payload)
  if (invalid) {
    return { error: invalid }
  }

  const supabase = await createClient()

  const { data, error } = await supabase
    .from('catalog_vehicles')
    .update({
      ...payload,
      updated_by: profile.id,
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
  await recalculateChinaVehiclePublicPrice(id)
  return { ok: true }
}

// Borrado duro: muerto (docs/papelera-vehiculos.md §11 etapa 5). «Eliminar»
// ahora es `sendToTrash([{ origin: 'china', id }])`
// (`@/features/vehiculos/actions/trash-actions`), que llama a la RPC
// `trash_vehicles` — el mismo mecanismo que USA y Oficina. Storage no se
// toca al mandar a la papelera (§4): `cleanupOrphanCatalogObjects` de acá
// abajo sigue viva porque la usan `deleteCatalogImage`/`syncCatalogImages`
// (reemplazo de foto), no el borrado del vehículo.

// ── Imágenes de vehículos de catálogo ────────────────────────────────────────

export async function addCatalogImage(
  vehicleId: string,
  url: string,
  sortOrder: number,
) {
  await requireRole('admin', 'owner')
  const supabase = await createClient()

  const { error } = await supabase.from('catalog_vehicle_images').insert({
    catalog_vehicle_id: vehicleId,
    url,
    sort_order: sortOrder,
  })
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

export async function deleteCatalogImage(id: string) {
  await requireRole('admin', 'owner')
  const supabase = await createClient()

  const { data: row } = await supabase
    .from('catalog_vehicle_images')
    .select('url')
    .eq('id', id)
    .single()

  const { error } = await supabase
    .from('catalog_vehicle_images')
    .delete()
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }

  // Borrado seguro: elimina el objeto sólo si ya nadie lo referencia.
  if (row?.url) {
    await cleanupOrphanCatalogObjects(supabase, [row.url])
  }

  return { ok: true }
}

/**
 * Sincroniza las imágenes de un vehículo de catálogo con la lista final ordenada
 * (commit al guardar). Reemplaza las filas por `orderedUrls` (sort_order = índice)
 * y limpia del bucket los objetos que dejaron de estar referenciados.
 */
export async function syncCatalogImages(
  vehicleId: string,
  orderedUrls: string[],
) {
  await requireRole('admin', 'owner')
  const supabase = await createClient()

  // `catalog_vehicle_images` NO lleva la política de la papelera, a propósito:
  // el refcount de `cleanupOrphanCatalogObjects` tiene que contar las fotos
  // de un vehículo en la papelera (docs/papelera-vehiculos.md §4). Por eso el
  // borrar-y-reinsertar de abajo sí funcionaría sobre un padre escondido: se
  // pregunta por el padre primero, que sí lleva la política.
  const { data: parent } = await supabase
    .from('catalog_vehicles')
    .select('id')
    .eq('id', vehicleId)
    .maybeSingle()
  if (!parent) {
    return { error: VEHICLE_GONE }
  }

  const { data: current } = await supabase
    .from('catalog_vehicle_images')
    .select('url')
    .eq('catalog_vehicle_id', vehicleId)
  const currentUrls = (current ?? []).map((r) => r.url)

  const clean = orderedUrls.filter(Boolean)

  const { error: delErr } = await supabase
    .from('catalog_vehicle_images')
    .delete()
    .eq('catalog_vehicle_id', vehicleId)
  if (delErr) {
    return { error: delErr.message }
  }

  if (clean.length > 0) {
    const rows = clean.map((url, idx) => ({
      catalog_vehicle_id: vehicleId,
      url,
      sort_order: idx,
    }))
    const { error: insErr } = await supabase
      .from('catalog_vehicle_images')
      .insert(rows)
    if (insErr) {
      return { error: insErr.message }
    }
  }

  const removed = currentUrls.filter((u) => !clean.includes(u))
  if (removed.length > 0) {
    await cleanupOrphanCatalogObjects(supabase, removed)
  }

  return { ok: true }
}

export async function reorderCatalogImages(
  updates: { id: string; sort_order: number }[],
) {
  await requireRole('admin', 'owner')
  const supabase = await createClient()

  const results = await Promise.all(
    updates.map(({ id, sort_order }) =>
      supabase
        .from('catalog_vehicle_images')
        .update({ sort_order })
        .eq('id', id),
    ),
  )
  const err = results.find((r) => r.error)
  if (err?.error) {
    return { error: err.error.message }
  }
  return { ok: true }
}
