'use client'

import { GripVertical, Pencil } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { WebArticleCategoryUsage } from '@/features/configuracion/queries/web-article-categories'
import type { WebArticleCategory } from '@/types/database'

export function CategoryList({
  categories,
  usageById,
  busyId,
  dragIndex,
  overIndex,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onEdit,
  onToggleActive,
}: {
  categories: WebArticleCategory[]
  usageById: Record<string, WebArticleCategoryUsage>
  busyId: string | null
  dragIndex: number | null
  overIndex: number | null
  onDragStart: (i: number) => void
  onDragOver: (e: React.DragEvent, i: number) => void
  onDrop: (e: React.DragEvent, i: number) => void
  onDragEnd: () => void
  onEdit: (category: WebArticleCategory) => void
  onToggleActive: (category: WebArticleCategory) => void
}) {
  return (
    <ul className="space-y-2">
      {categories.map((category, i) => {
        const usage = usageById[category.id] ?? { total: 0, published: 0 }
        return (
          <li
            key={category.id}
            draggable
            onDragStart={() => onDragStart(i)}
            onDragOver={(e) => onDragOver(e, i)}
            onDrop={(e) => onDrop(e, i)}
            onDragEnd={onDragEnd}
            className={cn(
              'card flex items-center gap-3 p-4',
              dragIndex === i && 'opacity-50',
              overIndex === i && dragIndex !== i && 'border-(--color-copper)',
            )}
          >
            <span
              className="flex-none cursor-grab text-(--color-ink-faint)"
              aria-hidden
            >
              <GripVertical size={16} />
            </span>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="m-0 text-sm font-medium">{category.label}</p>
                {category.is_active ? null : (
                  <span className="badge">Jubilada</span>
                )}
              </div>
              <p className="m-0 mt-0.5 text-xs text-(--color-ink-faint)">
                {category.slug} ·{' '}
                {usage.total === 0
                  ? 'sin guías'
                  : `${usage.total} guía${usage.total === 1 ? '' : 's'} (${usage.published} publicada${usage.published === 1 ? '' : 's'})`}
              </p>
            </div>

            <div className="flex flex-none items-center gap-2">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => onEdit(category)}
                aria-label="Editar"
                disabled={busyId === category.id}
              >
                <Pencil size={14} />
              </button>
              <button
                type="button"
                className={cn(
                  'btn btn-ghost btn-sm',
                  category.is_active && 'text-(--color-rust)',
                )}
                onClick={() => onToggleActive(category)}
                disabled={busyId === category.id}
              >
                {category.is_active ? 'Jubilar' : 'Reactivar'}
              </button>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
