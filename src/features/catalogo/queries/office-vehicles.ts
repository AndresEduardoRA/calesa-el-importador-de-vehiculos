import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { escapeLikePattern, quoteFilterValue } from '@/lib/search-pattern'
import type {
  OfficeVehicleCard,
  OfficeVehicleEditable,
  OfficeVehiclesResult,
  OfficeStatus,
} from '@/features/catalogo/types'

export const OFFICE_VEHICLES_PAGE_SIZE = 12

/**
 * Columnas publicables, listadas UNA POR UNA en vez de `*`.
 *
 * `note` y `min_price_usd` quedan fuera a propósito: son internas (ver
 * `OfficeInternalField` en `../types`). Un `*` las traería y la ficha que el
 * asesor abre delante del cliente filtraría el margen.
 *
 * `is_public` y `public_highlight` SÍ están: no son internas, son el estado de
 * vitrina que el listado pinta con `PublishedBadge` y que el panel de
 * publicación edita. Lo interno es el margen, no dónde se publica la ficha.
 *
 * `images:office_vehicle_images(url)` + `.limit(1, ...)` trae solo la portada
 * en la misma consulta, sin N+1 — igual que `fetchCatalogVehicles`.
 */
const PUBLIC_COLUMNS = [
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
  'is_public',
  'public_highlight',
  // Siempre NULL en lo que llega acá (la RLS esconde la papelera): viaja para
  // que `officeWebVisibility` espeje el `deleted_at IS NULL` de la vista.
  'deleted_at',
  'sort_order',
  'published_at',
  'custom_fields',
  'created_by',
  'updated_by',
  'created_at',
  'updated_at',
].join(', ')

const CARD_SELECT = `${PUBLIC_COLUMNS}, images:office_vehicle_images(url)`

/**
 * Página del catálogo Oficina. Búsqueda, filtro, orden y paginación
 * server-side (`count: 'exact'` + `.range()`), nunca la tabla completa.
 *
 *   · `includeInactive` solo lo pide el editor (admin/owner); el catálogo que
 *     ve el asesor trae únicamente `is_active = true`.
 *   · La búsqueda cruza marca, modelo y título.
 *   · Orden `sort_order` → `brand` → `title`, con desempate estable por `id`
 *     (imprescindible al paginar por offset).
 */
export async function getOfficeVehicles({
  q,
  status,
  page,
  includeInactive = false,
}: {
  q?: string | undefined
  status?: OfficeStatus | undefined
  page: number
  includeInactive?: boolean
}): Promise<OfficeVehiclesResult> {
  const supabase = await createClient()

  // `page` viene de la URL: saneamos para no producir un offset negativo.
  const safePage = Number.isFinite(page) ? Math.max(1, Math.trunc(page)) : 1
  const from = (safePage - 1) * OFFICE_VEHICLES_PAGE_SIZE
  const to = from + OFFICE_VEHICLES_PAGE_SIZE - 1
  const term = q?.trim() ?? ''

  let query = supabase
    .from('office_vehicles')
    .select(CARD_SELECT, { count: 'exact' })
    .order('sort_order')
    .order('brand')
    .order('title')
    .order('id')
    .order('sort_order', { referencedTable: 'office_vehicle_images' })
    .limit(1, { referencedTable: 'office_vehicle_images' })

  if (!includeInactive) {
    query = query.eq('is_active', true)
  }
  if (status) {
    query = query.eq('status', status)
  }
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
    // Sin esto, un fallo de RLS o de tipos se ve igual que "no hay resultados".
    throw new Error(`No se pudo cargar el catálogo: ${error.message}`)
  }

  return { rows: data ?? [], total: count ?? 0 }
}

/**
 * Un vehículo por id para la vista de detalle. Sin campos internos y **sin**
 * filtro `is_active`: un enlace directo a una ficha despublicada debe seguir
 * abriendo para quien pueda verla.
 */
export async function getOfficeVehicle(
  id: string,
): Promise<OfficeVehicleCard | null> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('office_vehicles')
    .select(`${PUBLIC_COLUMNS}, images:office_vehicle_images(url)`)
    .eq('id', id)
    .order('sort_order', { referencedTable: 'office_vehicle_images' })
    .maybeSingle<OfficeVehicleCard>()

  if (error) {
    throw new Error(`No se pudo cargar el vehículo: ${error.message}`)
  }

  return data ?? null
}

/**
 * Ficha COMPLETA para el editor, con `note` y `min_price_usd`.
 *
 * Es la única lectura que los trae. No repite el chequeo de rol: la RLS de
 * `office_vehicles` ya restringe la escritura, y la página que la llama hace su
 * propio gate antes de renderizar el editor.
 */
export async function getOfficeVehicleForEdit(
  id: string,
): Promise<OfficeVehicleEditable | null> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('office_vehicles')
    .select('*')
    .eq('id', id)
    .maybeSingle<OfficeVehicleEditable>()

  if (error) {
    throw new Error(`No se pudo cargar el vehículo: ${error.message}`)
  }

  return data ?? null
}
