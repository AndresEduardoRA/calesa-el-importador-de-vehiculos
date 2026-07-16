import { createClient } from '@/lib/supabase/client'
import type { CommentRow } from '@/features/cotizaciones/list/lib/comment-tree'

/** Comentarios de una cotización (planos, con su autor), ordenados por fecha. */
export async function fetchQuoteComments(
  quoteId: string,
): Promise<CommentRow[]> {
  const supabase = createClient()
  const { data } = await supabase
    .from('quote_comments')
    .select('*, author:profiles!author_id(handle, full_name)')
    .eq('quote_id', quoteId)
    .order('created_at')
  return (data ?? []) as CommentRow[]
}

/**
 * Suscribe a los cambios (realtime) de los comentarios de una cotización.
 * Devuelve la función para desuscribirse.
 */
export function subscribeToQuoteComments(
  quoteId: string,
  onChange: () => void,
): () => void {
  const supabase = createClient()
  const channel = supabase
    .channel(`quote-comments-${quoteId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'quote_comments',
        filter: `quote_id=eq.${quoteId}`,
      },
      () => {
        onChange()
      },
    )
    .subscribe()

  return () => {
    supabase.removeChannel(channel)
  }
}
