import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { CatalogCategory } from '@/types/database'

/**
 * Categorías del catálogo China, para el tab China de `/vehiculos`.
 *
 * Vive acá y no en `features/cotizaciones` porque el consumidor es esta página;
 * la lectura equivalente del cotizador está embebida en `getNewQuoteData()`
 * (`src/features/cotizaciones/queries/new-quote.ts`), que trae además vehículos
 * y factores de depreciación y no sirve para esto.
 */
export async function getCatalogCategories(): Promise<CatalogCategory[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('catalog_categories')
    .select('*')
    .order('sort_order')
    .order('name')
    .returns<CatalogCategory[]>()

  if (error) {
    throw new Error(`No se pudieron cargar las categorías: ${error.message}`)
  }
  return data ?? []
}
