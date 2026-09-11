'use client'

import { GripVertical, Pencil, Trash2 } from 'lucide-react'
import { WEB_FAQ_CATEGORIES } from '@/features/configuracion/lib/web-faqs-validation'
import { cn } from '@/lib/utils'
import type { WebFaq } from '@/types/database'

const CATEGORY_LABELS = Object.fromEntries(
  WEB_FAQ_CATEGORIES.map((c) => [c.value, c.label]),
)

export function FaqList({
  faqs,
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
  faqs: WebFaq[]
  busyId: string | null
  dragIndex: number | null
  overIndex: number | null
  onDragStart: (i: number) => void
  onDragOver: (e: React.DragEvent, i: number) => void
  onDrop: (e: React.DragEvent, i: number) => void
  onDragEnd: () => void
  onEdit: (faq: WebFaq) => void
  onTogglePublished: (faq: WebFaq) => void
  onDelete: (faq: WebFaq) => void
}) {
  return (
    <ul className="space-y-2">
      {faqs.map((faq, i) => (
        <li
          key={faq.id}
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
                {CATEGORY_LABELS[faq.category] ?? faq.category}
              </span>
              {faq.is_published ? (
                <span className="badge badge-pine">Publicada</span>
              ) : (
                <span className="badge">Borrador</span>
              )}
            </div>
            <p className="m-0 truncate text-sm font-medium">{faq.question}</p>
            <p className="m-0 mt-0.5 line-clamp-2 text-xs text-(--color-ink-faint)">
              {faq.answer}
            </p>
          </div>

          <div className="flex flex-none items-center gap-2">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onEdit(faq)}
              disabled={busyId === faq.id}
              aria-label="Editar"
            >
              <Pencil size={14} />
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onTogglePublished(faq)}
              disabled={busyId === faq.id}
            >
              {faq.is_published ? 'Despublicar' : 'Publicar'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm text-(--color-rust)"
              onClick={() => onDelete(faq)}
              disabled={busyId === faq.id}
              aria-label="Borrar"
            >
              <Trash2 size={14} />
            </button>
          </div>
        </li>
      ))}
    </ul>
  )
}
