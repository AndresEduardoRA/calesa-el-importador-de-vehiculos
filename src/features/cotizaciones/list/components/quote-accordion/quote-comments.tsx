'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { toast } from 'sonner'
import { Loader2, Reply, Pencil, Trash2 } from 'lucide-react'
import { relativeTime } from '@/lib/utils'
import {
  addQuoteComment,
  editQuoteComment,
  deleteQuoteComment,
} from '@/features/cotizaciones/actions'
import { useConfirm } from '@/components/ui/use-confirm'

type CommentRow = {
  id: string
  quote_id: string
  user_id: string
  parent_id: string | null
  body: string
  is_deleted: boolean
  created_at: string
  updated_at: string
  author: { handle: string | null; full_name: string } | null
}

type CommentNode = CommentRow & { children: CommentNode[] }

function buildTree(flat: CommentRow[]): CommentNode[] {
  const map = new Map<string, CommentNode>()
  for (const c of flat) {
    map.set(c.id, { ...c, children: [] })
  }
  const roots: CommentNode[] = []
  for (const node of map.values()) {
    if (node.parent_id && map.has(node.parent_id)) {
      map.get(node.parent_id)!.children.push(node)
    } else {
      roots.push(node)
    }
  }
  const sort = (ns: CommentNode[]) => {
    ns.sort((a, b) => a.created_at.localeCompare(b.created_at))
    for (const n of ns) {
      sort(n.children)
    }
  }
  sort(roots)
  return roots
}

function CommentItem({
  node,
  currentUserId,
  isAdminOrOwner,
  onReply,
}: {
  node: CommentNode
  currentUserId: string
  isAdminOrOwner: boolean
  onReply: (parentId: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [editBody, setEditBody] = useState(node.body)
  const [saving, setSaving] = useState(false)
  const { confirm, dialog } = useConfirm()

  const canEdit = currentUserId === node.user_id || isAdminOrOwner

  async function save() {
    if (!editBody.trim()) {
      return
    }
    setSaving(true)
    const res = await editQuoteComment(node.id, editBody)
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setEditing(false)
  }

  async function remove() {
    if (!(await confirm('¿Eliminar este comentario?'))) {
      return
    }
    const res = await deleteQuoteComment(node.id)
    if (res.error) {
      toast.error(res.error)
    }
  }

  const authorName = node.author?.full_name ?? node.author?.handle ?? 'Usuario'

  return (
    <div className="space-y-1">
      {dialog}
      <div className="rounded bg-(--color-surface-1) p-3">
        {node.is_deleted ? (
          <p className="text-sm italic text-(--color-ink-faint)">
            Comentario eliminado
          </p>
        ) : (
          <>
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="text-xs font-medium">{authorName}</span>
              <span className="text-xs text-(--color-ink-faint)">
                {relativeTime(node.created_at)}
              </span>
            </div>
            {editing ? (
              <div className="space-y-2">
                <textarea
                  value={editBody}
                  onChange={(e) => setEditBody(e.target.value)}
                  rows={2}
                  className="input w-full text-sm"
                  autoFocus
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={save}
                    disabled={saving}
                    className="btn btn-copper btn-sm"
                  >
                    {saving && <Loader2 size={12} className="animate-spin" />}{' '}
                    Guardar
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="btn btn-ghost btn-sm"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <p className="whitespace-pre-line text-sm">{node.body}</p>
            )}
            {!editing && (
              <div className="mt-1 flex gap-3">
                <button
                  type="button"
                  onClick={() => onReply(node.id)}
                  className="flex items-center gap-1 text-xs text-(--color-ink-faint) hover:text-(--color-ink)"
                >
                  <Reply size={12} /> Responder
                </button>
                {canEdit && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(true)
                        setEditBody(node.body)
                      }}
                      className="flex items-center gap-1 text-xs text-(--color-ink-faint) hover:text-(--color-ink)"
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={remove}
                      className="flex items-center gap-1 text-xs text-(--color-rust) hover:opacity-80"
                    >
                      <Trash2 size={12} />
                    </button>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>
      {node.children.length > 0 && (
        <div className="ml-6 space-y-1 border-l border-(--color-line) pl-3">
          {node.children.map((child) => (
            <CommentItem
              key={child.id}
              node={child}
              currentUserId={currentUserId}
              isAdminOrOwner={isAdminOrOwner}
              onReply={onReply}
            />
          ))}
        </div>
      )}
    </div>
  )
}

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
  const [comments, setComments] = useState<CommentRow[]>([])
  const [loading, setLoading] = useState(true)
  const [body, setBody] = useState('')
  const [replyTo, setReplyTo] = useState<string | null>(null)
  const [posting, setPosting] = useState(false)
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE)

  const isAdminOrOwner =
    currentUserRole === 'admin' || currentUserRole === 'owner'

  useEffect(() => {
    const supabase = createClient()
    let mounted = true

    async function load() {
      const { data, error } = await supabase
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
