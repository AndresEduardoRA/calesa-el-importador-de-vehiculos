import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { QUOTE_DETAIL_SELECT } from '@/features/cotizaciones/queries/quote-select'
import type { QuoteDetail } from '@/features/cotizaciones/types'

/**
 * Una cotización por id para el editor (`/cotizaciones/[id]/editar`).
 *
 * Usa el mismo `QUOTE_DETAIL_SELECT` que el listado: el editor necesita todo lo
 * que el drawer muestra, más `kind` e `invoice_*`, que ya vienen ahí.
 *
 * Devuelve `null` si no existe o si la RLS no la deja ver — la página responde
 * con `notFound()`.
 */
export async function getQuoteForEdit(id: string): Promise<QuoteDetail | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('quotes')
    .select(QUOTE_DETAIL_SELECT)
    .eq('id', id)
    .maybeSingle()

  return (data as unknown as QuoteDetail | null) ?? null
}
