import { createClient } from '@/lib/supabase/client'
import { escapeLikePattern, quoteFilterValue } from '@/lib/search-pattern'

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
