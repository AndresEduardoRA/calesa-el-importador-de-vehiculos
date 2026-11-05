import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { QuoteDetail } from '@/features/cotizaciones/types'
import type { CatalogVehicle, CatalogVehicleImage } from '@/types/database'
import { QUOTE_SHARE_SELECT } from '@/features/cotizaciones/queries/quote-select'

/** Vehículo del catálogo China con sus fotos sin ordenar (se ordenan en JS). */
export type QuoteForShareCatalog = CatalogVehicle & {
  images: Pick<CatalogVehicleImage, 'url' | 'sort_order'>[]
}

/**
 * Una cotización con todo lo que necesita el editor de compartir (`/compartir/[id]`).
 *
 * Es el `SELECT` de `QuoteDetail` (para que `buildAccordionExportData` funcione
 * sin tocarlo) más las fotos de los otros dos orígenes: `import_source` decide
 * de dónde salen — `vehicle.image_url…image_url_5` en USA, `catalog.images[]`
 * en China, `officeImages.images[]` en Oficina y `dealerImages.images[]` en una Compra
 * dealer USA con ficha vinculada.
 */
export type QuoteForShare = QuoteDetail & {
  catalog: QuoteForShareCatalog | null
  /** Fotos del vehículo de Oficina, sin ordenar (se ordenan en JS). */
  officeImages: { images: { url: string; sort_order: number }[] } | null
  /** Fotos de la ficha dealer, sin ordenar (se ordenan en JS). Sólo `url` y `sort_order`. */
  dealerImages: { images: { url: string; sort_order: number }[] } | null
}

/**
 * Trae una cotización por id para el editor de compartir. Devuelve `null` si no
 * existe o si la RLS no la deja ver — la página responde con `notFound()`.
 */
export async function getQuoteForShare(
  id: string,
): Promise<QuoteForShare | null> {
  const supabase = await createClient()
  // Las fotos del catálogo se ordenan por `sort_order` en `buildEditorQuote`, no
  // aquí: PostgREST no ordena de forma fiable un embed anidado a dos niveles.
  const { data } = await supabase
    .from('quotes')
    .select(QUOTE_SHARE_SELECT)
    .eq('id', id)
    .maybeSingle()

  return (data as unknown as QuoteForShare | null) ?? null
}
