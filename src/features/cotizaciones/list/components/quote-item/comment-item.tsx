'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Loader2, Pencil, Reply, Trash2 } from 'lucide-react'
import { relativeTime } from '@/lib/utils'
import {
  editQuoteComment,
  deleteQuoteComment,
} from '@/features/cotizaciones/actions'
import { useConfirm } from '@/components/ui/use-confirm'
import type { CommentNode } from '@/features/cotizaciones/list/lib/comment-tree'

export function CommentItem({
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

  const canEdit = currentUserId === node.author_id || isAdminOrOwner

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
