import { createClient } from '@/lib/supabase/client'
import type { QuoteRevision } from '@/types/database'

/** Una revisión con el nombre de quien la hizo, para pintar la tab «Cambios». */
export interface QuoteRevisionRow extends QuoteRevision {
  author: { full_name: string | null } | null
}

/**
 * Historial de ediciones de una cotización, más reciente primero.
 *
 * Fetch on-demand desde el drawer (RLS bajo la sesión del browser), igual que
 * los adjuntos: el drawer abre sin fetch porque `getQuotesList` ya trae el
 * `QuoteDetail`, y las tabs pesadas se piden al abrirlas.
 *
 * Devuelve `[]` para quien no puede ver el historial: la policy
 * "quote_revisions: leer autor y admin" lo limita al autor de la cotización y a
 * admin/owner, así que a un asesor ajeno la query le vuelve vacía (no da error).
 */
export async function fetchQuoteRevisions(
  quoteId: string,
): Promise<QuoteRevisionRow[]> {
  const supabase = createClient()
  const { data } = await supabase
    .from('quote_revisions')
    .select(
      'id, quote_id, changed_by, changed_at, changes, note, author:profiles!quote_revisions_changed_by_fkey(full_name)',
    )
    .eq('quote_id', quoteId)
    .order('changed_at', { ascending: false })

  return (data ?? []) as unknown as QuoteRevisionRow[]
}
