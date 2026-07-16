'use client'

import { useState } from 'react'
import { Loader2, Reply } from 'lucide-react'
import { useQuoteComments } from '@/features/cotizaciones/list/hooks/use-quote-comments'
import { CommentItem } from './comment-item'

const INITIAL_VISIBLE = 3
const LOAD_MORE_BATCH = 10

export function QuoteComments({
  quoteId,
  currentUserId,
  currentUserRole,
}: {
  quoteId: string
  currentUserId: string
  currentUserRole?: string | undefined
}) {
  const { loading, body, setBody, replyTo, setReplyTo, posting, post, tree } =
    useQuoteComments(quoteId)
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE)

  const isAdminOrOwner =
    currentUserRole === 'admin' || currentUserRole === 'owner'

  const visibleTree = tree.slice(0, visibleCount)
  const hasMore = visibleCount < tree.length

  return (
    <div className="space-y-3 border-t border-(--color-line) p-4">
      <h4 className="text-sm font-semibold text-(--color-ink-soft)">
        Comentarios
      </h4>

      {loading ? (
        <Loader2 size={16} className="animate-spin text-(--color-ink-faint)" />
      ) : tree.length === 0 ? (
        <p className="text-xs text-(--color-ink-faint)">Sin comentarios aún.</p>
      ) : (
        <div className="space-y-2">
          <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
            {visibleTree.map((node) => (
              <CommentItem
                key={node.id}
                node={node}
                currentUserId={currentUserId}
                isAdminOrOwner={isAdminOrOwner}
                onReply={(id) => setReplyTo(id)}
              />
            ))}
          </div>
          {hasMore && (
            <button
              type="button"
              onClick={() => setVisibleCount((v) => v + LOAD_MORE_BATCH)}
              className="text-xs text-(--color-ink-faint) hover:text-(--color-ink) transition-colors"
            >
              Cargar más ({tree.length - visibleCount} restantes)
            </button>
          )}
        </div>
      )}

      <div className="space-y-2">
        {replyTo && (
          <div className="flex items-center gap-2 text-xs text-(--color-ink-faint)">
            <Reply size={12} /> Respondiendo a un comentario
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              className="text-(--color-rust) hover:opacity-80"
            >
              × Cancelar
            </button>
          </div>
        )}
        <div className="flex gap-2">
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Escribe un comentario…"
            rows={2}
            className="input flex-1 text-sm"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault()
                post()
              }
            }}
          />
          <button
            type="button"
            onClick={post}
            disabled={posting || !body.trim()}
            className="btn btn-copper btn-sm self-end"
          >
            {posting && <Loader2 size={12} className="animate-spin" />}
            Comentar
          </button>
        </div>
      </div>
    </div>
  )
}
