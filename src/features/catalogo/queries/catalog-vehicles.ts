import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'

/** Mismo `SELECT` que `fetchCatalogVehicleById` (China, cliente). */
const SELECT = '*, images:catalog_vehicle_images(url)'

/**
 * Un vehículo del catálogo China por id, para la ficha completa
 * (`/vehiculos/china/[id]`). `server-only`: la página que la llama es un
 * Server Component y la regla dura del repo es que las páginas leen por
 * `queries/`, no con el fetcher cliente del cotizador.
 *
 * **Sin** `.limit(1)` en las imágenes (galería completa, no solo portada) y
 * **sin** filtro `is_active`: un enlace directo a un modelo despublicado
 * debe seguir abriendo para quien pueda verlo — mismo argumento que
 * `getOfficeVehicle` (`catalogo/queries/office-vehicles.ts:130-134`).
 */
export async function getCatalogVehicle(
  id: string,
): Promise<CatalogVehicleCard | null> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('catalog_vehicles')
    .select(SELECT)
    .eq('id', id)
    .order('sort_order', { referencedTable: 'catalog_vehicle_images' })
    .maybeSingle<CatalogVehicleCard>()

  if (error) {
    throw new Error(`No se pudo cargar el vehículo: ${error.message}`)
  }

  return data ?? null
}
