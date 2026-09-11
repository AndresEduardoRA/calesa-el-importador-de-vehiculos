'use client'

import { GripVertical, Pencil, Trash2 } from 'lucide-react'
import { WEB_ARTICLE_CATEGORIES } from '@/features/configuracion/lib/web-articles-validation'
import { cn } from '@/lib/utils'
import type { AuthorOption } from '@/features/configuracion/queries/web-articles'
import type { WebArticle } from '@/types/database'

const CATEGORY_LABELS = Object.fromEntries(
  WEB_ARTICLE_CATEGORIES.map((c) => [c.value, c.label]),
)

export function ArticleList({
  articles,
  authorsById,
  busyId,
  dragIndex,
  overIndex,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onEdit,
  onTogglePublished,
  onDelete,
}: {
  articles: WebArticle[]
  authorsById: Record<string, AuthorOption>
  busyId: string | null
  dragIndex: number | null
  overIndex: number | null
  onDragStart: (i: number) => void
  onDragOver: (e: React.DragEvent, i: number) => void
  onDrop: (e: React.DragEvent, i: number) => void
  onDragEnd: () => void
  onEdit: (article: WebArticle) => void
  onTogglePublished: (article: WebArticle) => void
  onDelete: (article: WebArticle) => void
}) {
  return (
    <ul className="space-y-2">
      {articles.map((article, i) => {
        const author = article.author_id ? authorsById[article.author_id] : null
        return (
          <li
            key={article.id}
            draggable
            onDragStart={() => onDragStart(i)}
            onDragOver={(e) => onDragOver(e, i)}
            onDrop={(e) => onDrop(e, i)}
            onDragEnd={onDragEnd}
            className={cn(
              'card flex items-start gap-3 p-4',
              dragIndex === i && 'opacity-50',
              overIndex === i && dragIndex !== i && 'border-(--color-copper)',
            )}
          >
            <span
              className="mt-1 flex-none cursor-grab text-(--color-ink-faint)"
              aria-hidden
            >
              <GripVertical size={16} />
            </span>

            <div className="min-w-0 flex-1">
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <span className="badge">
                  {CATEGORY_LABELS[article.category] ?? article.category}
                </span>
                {article.is_published ? (
                  <span className="badge badge-pine">Publicada</span>
                ) : (
                  <span className="badge">Borrador</span>
                )}
                {article.reading_minutes != null && (
                  <span className="text-xs text-(--color-ink-faint)">
                    {article.reading_minutes} min de lectura
                  </span>
                )}
                {author && (
                  <span className="text-xs text-(--color-ink-faint)">
                    · {author.full_name}
                  </span>
                )}
              </div>
              <p className="m-0 truncate text-sm font-medium">
                {article.title}
              </p>
              <p className="m-0 mt-0.5 truncate text-xs text-(--color-ink-faint)">
                /guias/{article.slug}
              </p>
            </div>

            <div className="flex flex-none items-center gap-2">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => onEdit(article)}
                disabled={busyId === article.id}
                aria-label="Editar"
              >
                <Pencil size={14} />
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => onTogglePublished(article)}
                disabled={busyId === article.id}
              >
                {article.is_published ? 'Despublicar' : 'Publicar'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm text-(--color-rust)"
                onClick={() => onDelete(article)}
                disabled={busyId === article.id}
                aria-label="Borrar"
              >
                <Trash2 size={14} />
              </button>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
