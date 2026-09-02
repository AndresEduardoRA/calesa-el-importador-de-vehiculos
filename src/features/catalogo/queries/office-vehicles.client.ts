import { createClient } from '@/lib/supabase/client'
import { escapeLikePattern, quoteFilterValue } from '@/lib/search-pattern'
import type {
  OfficeVehicleCard,
  OfficeVehiclesResult,
} from '@/features/catalogo/types'

export const OFFICE_CATALOG_VEHICLES_PAGE_SIZE = 10

/**
 * Columnas publicables, duplicadas de `PUBLIC_COLUMNS` en
 * `office-vehicles.ts`: ese archivo es `server-only` y no se puede importar
 * desde un `.client.ts`. Igual que ahí, `note`/`min_price_usd` quedan afuera
 * a propósito (ver `OfficeInternalField` en `../types`) — el catálogo Oficina
 * del cotizador se abre delante del cliente.
 */
const CARD_SELECT = [
  'id',
  'source_vehicle_id',
  'brand',
  'model',
  'year',
  'vin',
  'plate',
  'color',
  'title',
  'description',
  'condition',
  'mileage_km',
  'transmission',
  'fuel_type',
  'engine_type',
  'drivetrain',
  'body_style',
  'doors',
  'passengers',
  'price_usd',
  'price_bob',
  'is_negotiable',
  'accepts_trade_in',
  'status',
  'reserved_for_lead_id',
  'sold_at',
  'sold_price_usd',
  'location',
  'has_plates',
  'is_active',
  'sort_order',
  'published_at',
  'custom_fields',
  'created_by',
  'updated_by',
  'created_at',
  'updated_at',
  'images:office_vehicle_images(url)',
].join(', ')

/**
 * Página del catálogo Oficina para el maestro-detalle del cotizador. Búsqueda,
 * orden y paginación server-side (`count: 'exact'` + `.range()`) — calco de
 * `fetchCatalogVehicles` (China), sin categorías (Oficina no tiene). No filtra
 * por `status` (se puede cotizar algo reservado) y excluye `is_active = false`
 * — mismo criterio que `fetchOfficeVehicleOptions`.
 */
export async function fetchOfficeCatalogVehicles({
  q,
  page,
}: {
  q?: string | undefined
  page: number
}): Promise<OfficeVehiclesResult> {
  const supabase = createClient()

  const safePage = Number.isFinite(page) ? Math.max(1, Math.trunc(page)) : 1
  const from = (safePage - 1) * OFFICE_CATALOG_VEHICLES_PAGE_SIZE
  const to = from + OFFICE_CATALOG_VEHICLES_PAGE_SIZE - 1
  const term = q?.trim() ?? ''

  let query = supabase
    .from('office_vehicles')
    .select(CARD_SELECT, { count: 'exact' })
    .eq('is_active', true)
    .order('sort_order')
    .order('brand')
    .order('title')
    .order('id')
    .order('sort_order', { referencedTable: 'office_vehicle_images' })
    .limit(1, { referencedTable: 'office_vehicle_images' })

  if (term) {
    const pattern = quoteFilterValue(`%${escapeLikePattern(term)}%`)
    query = query.or(
      `brand.ilike.${pattern},model.ilike.${pattern},title.ilike.${pattern}`,
    )
  }

  const { data, count, error } = await query
    .range(from, to)
    .returns<OfficeVehicleCard[]>()

  if (error) {
    throw new Error(`No se pudo cargar el catálogo: ${error.message}`)
  }

  return { rows: data ?? [], total: count ?? 0 }
}

/**
 * Un vehículo por id con las columnas públicas completas, para hidratar el
 * vinculado (fijado en el header aunque no esté en la página visible) y para
 * refrescarlo tras editarlo. Sin filtro `is_active`: un vinculado desactivado
 * debe seguir mostrándose.
 */
export async function fetchOfficeVehicleCardById(
  id: string,
): Promise<OfficeVehicleCard | null> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('office_vehicles')
    .select(CARD_SELECT)
    .eq('id', id)
    .order('sort_order', { referencedTable: 'office_vehicle_images' })
    .limit(1, { referencedTable: 'office_vehicle_images' })
    .maybeSingle<OfficeVehicleCard>()

  if (error) {
    throw new Error(`No se pudo cargar el vehículo: ${error.message}`)
  }

  return data ?? null
}

/** Lo mínimo para elegir un vehículo de Oficina desde el cotizador. */
export interface OfficeVehicleOption {
  id: string
  title: string
  brand: string
  model: string | null
  year: number | null
  price_usd: number | null
  status: string
  imageUrl: string | null
}

/**
 * Busca vehículos del catálogo Oficina para el selector del cotizador.
 *
 * Trae sólo columnas publicables — nunca `note` ni `min_price_usd`, que son
 * internas (ver `OfficeInternalField` en `../types`): este selector se abre
 * delante del cliente.
 *
 * No filtra por `status`: se puede cotizar un vehículo reservado, y ver el
 * estado ahí mismo es justamente lo útil. Sí excluye los dados de baja
 * (`is_active = false`).
 */
export async function fetchOfficeVehicleOptions(
  q?: string,
): Promise<OfficeVehicleOption[]> {
  const supabase = createClient()

  let query = supabase
    .from('office_vehicles')
    .select(
      'id, title, brand, model, year, price_usd, status, images:office_vehicle_images(url)',
    )
    .eq('is_active', true)
    .order('sort_order')
    .order('brand')
    .order('id')
    .order('sort_order', { referencedTable: 'office_vehicle_images' })
    .limit(1, { referencedTable: 'office_vehicle_images' })
    .limit(30)

  const term = (q ?? '').trim()
  if (term) {
    const pattern = quoteFilterValue(`%${escapeLikePattern(term)}%`)
    query = query.or(
      `brand.ilike.${pattern},model.ilike.${pattern},title.ilike.${pattern}`,
    )
  }

  const { data } = await query
  return (data ?? []).map((v) => ({
    id: v.id,
    title: v.title,
    brand: v.brand,
    model: v.model,
    year: v.year,
    price_usd: v.price_usd,
    status: v.status,
    imageUrl: v.images?.[0]?.url ?? null,
  }))
}

/** Un vehículo de Oficina por id, para rehidratar el selector al editar. */
export async function fetchOfficeVehicleById(
  id: string,
): Promise<OfficeVehicleOption | null> {
  const supabase = createClient()
  const { data } = await supabase
    .from('office_vehicles')
    .select(
      'id, title, brand, model, year, price_usd, status, images:office_vehicle_images(url)',
    )
    .eq('id', id)
    .order('sort_order', { referencedTable: 'office_vehicle_images' })
    .limit(1, { referencedTable: 'office_vehicle_images' })
    .maybeSingle()

  if (!data) {
    return null
  }
  return {
    id: data.id,
    title: data.title,
    brand: data.brand,
    model: data.model,
    year: data.year,
    price_usd: data.price_usd,
    status: data.status,
    imageUrl: data.images?.[0]?.url ?? null,
  }
}
