'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { addQuoteComment } from '@/features/cotizaciones/actions'
import {
  fetchQuoteComments,
  subscribeToQuoteComments,
} from '@/features/cotizaciones/queries/quote-comments.client'
import {
  buildTree,
  type CommentRow,
} from '@/features/cotizaciones/list/lib/comment-tree'

/**
 * Carga de comentarios (con realtime) y publicación. Las queries viven en
 * `queries/quote-comments.client`; la presentación en `QuoteComments`.
 */
export function useQuoteComments(quoteId: string) {
  const [comments, setComments] = useState<CommentRow[]>([])
  const [loading, setLoading] = useState(true)
  const [body, setBody] = useState('')
  const [replyTo, setReplyTo] = useState<string | null>(null)
  const [posting, setPosting] = useState(false)

  useEffect(() => {
    let mounted = true

    async function load() {
      const rows = await fetchQuoteComments(quoteId)
      if (mounted) {
        setComments(rows)
        setLoading(false)
      }
    }
    load()

    const unsubscribe = subscribeToQuoteComments(quoteId, load)

    return () => {
      mounted = false
      unsubscribe()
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
