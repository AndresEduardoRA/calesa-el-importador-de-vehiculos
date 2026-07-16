'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { toast } from 'sonner'
import { addQuoteComment } from '@/features/cotizaciones/actions'
import {
  buildTree,
  type CommentRow,
} from '@/features/cotizaciones/list/lib/comment-tree'

/**
 * Carga de comentarios (con realtime) y publicación. La presentación
 * (lista + formulario) vive en `QuoteComments`.
 */
export function useQuoteComments(quoteId: string) {
  const [comments, setComments] = useState<CommentRow[]>([])
  const [loading, setLoading] = useState(true)
  const [body, setBody] = useState('')
  const [replyTo, setReplyTo] = useState<string | null>(null)
  const [posting, setPosting] = useState(false)

  useEffect(() => {
    const supabase = createClient()
    let mounted = true

    async function load() {
      const { data } = await supabase
        .from('quote_comments')
        .select('*, author:profiles!author_id(handle, full_name)')
        .eq('quote_id', quoteId)
        .order('created_at')
      if (mounted) {
        setComments((data ?? []) as CommentRow[])
        setLoading(false)
      }
    }
    load()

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
          load()
        },
      )
      .subscribe()

    return () => {
      mounted = false
      supabase.removeChannel(channel)
    }
  }, [quoteId])

  async function post() {
    if (!body.trim()) {
      return
    }
    setPosting(true)
    const res = await addQuoteComment(quoteId, body, replyTo)
    setPosting(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setBody('')
    setReplyTo(null)
  }

  const tree = buildTree(comments)

  return {
    loading,
    body,
    setBody,
    replyTo,
    setReplyTo,
    posting,
    post,
    tree,
  }
}
