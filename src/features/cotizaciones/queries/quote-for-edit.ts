import 'server-only'

import { createClient } from '@/lib/supabase/server'
import {
  DEALER_PAIR_EDIT_SELECT,
  QUOTE_DETAIL_SELECT,
} from '@/features/cotizaciones/queries/quote-select'
import {
  buildDealerPairForEdit,
  type DealerPairEditRow,
  type DealerPairForEdit,
} from '@/features/cotizaciones/dealer/lib/dealer-pair-edit'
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

/**
 * Las dos filas de la pareja dealer 20/40 de la cotización que se abre
 * (docs/dealer-pareja.md §3.4): lo que cambia con el contenedor, el destino y el
 * `updated_at` que el RPC `update_dealer_quote_pair` espera. Es la ÚNICA lectura
 * que `/editar` suma a lo de siempre, y siempre son **dos filas**: acotado por
 * diseño (el índice único `quotes_dealer_pair_container_key` admite un 20 y un
 * 40 por `dealer_pair_id`), así que no hay `.range()` ni conteo que pedir.
 *
 * Devuelve `null` si no son exactamente un 20 y un 40.
 */
export async function getDealerPairForEdit(
  pairId: string,
): Promise<DealerPairForEdit | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('quotes')
    .select(DEALER_PAIR_EDIT_SELECT)
    .eq('dealer_pair_id', pairId)

  return buildDealerPairForEdit(
    pairId,
    (data as unknown as DealerPairEditRow[] | null) ?? [],
  )
}
