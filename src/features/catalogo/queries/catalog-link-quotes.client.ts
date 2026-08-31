import { createClient } from '@/lib/supabase/client'
import { QUOTE_LINKS_SELECT } from '@/features/cotizaciones/queries/quote-select'
import type { QuoteWithLinks } from '@/features/cotizaciones/types'

export const CATALOG_LINK_QUOTES_PAGE_SIZE = 10

export interface CatalogLinkQuotesResult {
  items: QuoteWithLinks[]
  total: number
}

type QuoteRow = Omit<QuoteWithLinks, 'vehicle' | 'lead'> & {
  lead: { id: string | null; full_name: string | null } | null
}

/**
 * Cotizaciones enlazadas a un vehículo de catálogo (China u Oficina), para la
 * tab «Cotizaciones» de sus fichas completas. Mismo patrón que
 * `vehiculos/queries/vehicle-quotes.client.ts`, pero acá no hay un `Vehicle`
 * de subasta que inyectar por contexto — `QUOTE_LINKS_SELECT` no trae un
 * embed de `catalog_vehicles`/`office_vehicles` (`quote-select.ts`), así que
 * cada fila queda con `vehicle: null`, que el tipo ya permite
 * (`QuoteWithLinks.vehicle`, `cotizaciones/types.ts`).
 *
 * Un solo archivo para los dos orígenes: la única diferencia entre "las
 * cotizaciones de este modelo de China" y "la cotización de esta unidad de
 * Oficina" es qué columna filtrar.
 */
export async function fetchQuotesLinkedTo({
  column,
  id,
  page,
  q,
}: {
  column: 'catalog_vehicle_id' | 'office_vehicle_id'
  id: string
  page: number
  q?: string | undefined
}): Promise<CatalogLinkQuotesResult> {
  const supabase = createClient()
  const safePage = Number.isFinite(page) ? Math.max(1, Math.trunc(page)) : 1
  const from = (safePage - 1) * CATALOG_LINK_QUOTES_PAGE_SIZE
  const to = from + CATALOG_LINK_QUOTES_PAGE_SIZE - 1

  let query = supabase
    .from('quotes')
    .select(QUOTE_LINKS_SELECT, { count: 'exact' })
    .eq(column, id)

  const term = q?.trim()
  if (term) {
    query = query.ilike('title', `%${term}%`)
  }

  const { data, count, error } = await query
    .order('created_at', { ascending: false })
    .range(from, to)

  if (error) {
    throw new Error(`No se pudieron cargar las cotizaciones: ${error.message}`)
  }

  const rows = (data as unknown as QuoteRow[]) ?? []
  const items: QuoteWithLinks[] = rows.map((row) => ({
    ...row,
    vehicle: null,
    lead:
      row.lead?.id && row.lead?.full_name
        ? { id: row.lead.id, full_name: row.lead.full_name }
        : null,
  }))

  return { items, total: count ?? 0 }
}
