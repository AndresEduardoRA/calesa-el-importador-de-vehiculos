import { createClient } from '@/lib/supabase/client'
import { escapeLikePattern } from '@/lib/search-pattern'
import type { LeadSafe, LeadType } from '@/types/database'

export const QUOTE_LEADS_PAGE_SIZE = 10

export interface QuoteLeadsResult {
  rows: Pick<LeadSafe, 'id' | 'full_name' | 'type'>[]
  total: number
}

/**
 * Página de leads para el selector de cliente del cotizador (tab Cliente),
 * mismo patrón que `fetchQuoteVehicles`: búsqueda + paginación server-side en
 * vez de traer toda la tabla al cliente. `count: 'exact'` + `.range()` para
 * el total y la página (como el listado de `leads` — ver `getLeadsList`).
 *
 * RLS: bajo la sesión del usuario en el browser (misma vista `leads_safe` que
 * usa el resto del cotizador).
 */
export async function fetchQuoteLeads({
  q,
  tipo,
  page,
}: {
  q?: string | undefined
  /** Filtro por clasificación (lead/prospecto/cliente); vacío = todos. */
  tipo?: LeadType | undefined
  page: number
}): Promise<QuoteLeadsResult> {
  const supabase = await createClient()

  // `page` puede venir de un estado local reseteado por props; saneamos igual
  // que `fetchQuoteVehicles` para evitar un offset negativo.
  const safePage = Number.isFinite(page) ? Math.max(1, Math.trunc(page)) : 1
  const from = (safePage - 1) * QUOTE_LEADS_PAGE_SIZE
  const to = from + QUOTE_LEADS_PAGE_SIZE - 1
  const trimmed = q?.trim()

  let query = supabase
    .from('leads_safe')
    .select('id, full_name, type', { count: 'exact' })
    .order('full_name')

  if (trimmed) {
    query = query.ilike('full_name', `%${escapeLikePattern(trimmed)}%`)
  }
  if (tipo) {
    query = query.eq('type', tipo)
  }

  const { data, count, error } = await query
    .range(from, to)
    .returns<Pick<LeadSafe, 'id' | 'full_name' | 'type'>[]>()

  if (error) {
    throw new Error(`No se pudieron cargar los clientes: ${error.message}`)
  }

  return {
    rows: data ?? [],
    total: count ?? 0,
  }
}
