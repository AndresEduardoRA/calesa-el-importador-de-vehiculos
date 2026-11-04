import { createClient } from '@/lib/supabase/client'
import { normalizeSearch } from '@/lib/utils'
import { applyQuoteListOrder } from '@/features/cotizaciones/queries/quote-list-order'
import type { ImportSource } from '@/types/database'

/**
 * Búsqueda de cotizaciones para el picker de "referenciar" del chat — NO el
 * buscador de `/cotizaciones` (`getQuotesList`, server-only). Mismo criterio
 * que ese: `quotes.title` suele venir vacío, así que el campo que de verdad
 * identifica una cotización a simple vista es el CLIENTE (`leads_safe.
 * full_name`) — a diferencia del buscador completo, acá no se suma el
 * vehículo (evitaría el embed de tres tablas por origen — usa/china/oficina —
 * solo para un picker de baja frecuencia; ver README de chat, límite
 * conocido). "quotes: leer" es `USING (true)`, así que no hace falta ningún
 * filtro de alcance más allá del cap.
 */
export interface QuoteReferenceResult {
  id: string
  title: string | null
  import_source: ImportSource
  computed_total_usd: number | null
  lead_name: string | null
  /**
   * 20 | 40 en una Compra dealer USA: la pareja tiene dos cotizaciones con el mismo título y cliente, y sin el
   * contenedor el picker mostraría dos entradas idénticas (docs/dealer-pareja.md §6.6).
   */
  dealer_container: number | null
  /** Sólo una dealer en pareja lleva el contenedor en su rótulo (`quoteReferenceLabel`). */
  dealer_pair_id: string | null
}

const QUOTE_REFERENCE_CAP = 200

export async function searchQuotesForReference(
  query: string,
): Promise<{ items: QuoteReferenceResult[]; hasMore: boolean }> {
  const supabase = createClient()
  const { data } = await applyQuoteListOrder(
    supabase
      .from('quotes')
      .select(
        'id, title, import_source, computed_total_usd, dealer_container, dealer_pair_id, lead:leads_safe(full_name)',
      ),
  )
    .limit(QUOTE_REFERENCE_CAP)
    .returns<
      {
        id: string
        title: string | null
        import_source: string
        computed_total_usd: number | null
        dealer_container: number | null
        dealer_pair_id: string | null
        lead: { full_name: string } | null
      }[]
    >()

  const rows = (data ?? []).map((q) => ({
    id: q.id,
    title: q.title,
    import_source: q.import_source as ImportSource,
    computed_total_usd: q.computed_total_usd,
    lead_name: q.lead?.full_name ?? null,
    dealer_container: q.dealer_container,
    dealer_pair_id: q.dealer_pair_id,
  }))

  const needle = normalizeSearch(query.trim())
  const items = needle
    ? rows.filter(
        (q) =>
          normalizeSearch(q.title ?? '').includes(needle) ||
          normalizeSearch(q.lead_name ?? '').includes(needle),
      )
    : rows

  // Sin paginación real (mismo criterio que el modo búsqueda de
  // `getQuotesList`): el cap ya acota el costo, y una segunda página de un
  // picker de referencia no pagaría su complejidad.
  return { items, hasMore: false }
}
