'use client'

import { GripVertical, Pencil, ShieldOff, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { LeadOption } from '@/features/configuracion/queries/web-testimonials'
import type { WebTestimonial } from '@/types/database'

export function TestimonialList({
  testimonials,
  leadsById,
  busyId,
  dragIndex,
  overIndex,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onEdit,
  onTogglePublished,
  onWithdraw,
  onDelete,
}: {
  testimonials: WebTestimonial[]
  leadsById: Record<string, LeadOption>
  busyId: string | null
  dragIndex: number | null
  overIndex: number | null
  onDragStart: (i: number) => void
  onDragOver: (e: React.DragEvent, i: number) => void
  onDrop: (e: React.DragEvent, i: number) => void
  onDragEnd: () => void
  onEdit: (testimonial: WebTestimonial) => void
  onTogglePublished: (testimonial: WebTestimonial) => void
  onWithdraw: (testimonial: WebTestimonial) => void
  onDelete: (testimonial: WebTestimonial) => void
}) {
  return (
    <ul className="space-y-2">
      {testimonials.map((testimonial, i) => {
        const lead = testimonial.lead_id ? leadsById[testimonial.lead_id] : null
        const withdrawn = testimonial.consent_withdrawn_at != null
        const consentGiven = testimonial.consent_given_by != null
        const busy = busyId === testimonial.id

        return (
          <li
            key={testimonial.id}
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
                {withdrawn ? (
                  <span className="badge badge-rust">Retirado</span>
                ) : testimonial.is_published ? (
                  <span className="badge badge-pine">Publicado</span>
                ) : (
                  <span className="badge">Borrador</span>
                )}
                {!withdrawn && !consentGiven && (
                  <span className="text-xs text-(--color-ink-faint)">
                    Sin consentimiento
                  </span>
                )}
                {testimonial.city && (
                  <span className="text-xs text-(--color-ink-faint)">
                    · {testimonial.city}
                  </span>
                )}
                {lead && (
                  <span className="text-xs text-(--color-ink-faint)">
                    · lead: {lead.full_name}
                  </span>
                )}
              </div>
              <p className="m-0 truncate text-sm font-medium">
                {testimonial.client_name}
              </p>
              <p className="m-0 mt-0.5 truncate text-xs text-(--color-ink-faint)">
                {testimonial.quote}
              </p>
            </div>

            <div className="flex flex-none items-center gap-2">
              {!withdrawn && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => onEdit(testimonial)}
                  disabled={busy}
                  aria-label="Editar"
                >
                  <Pencil size={14} />
                </button>
              )}
              {!withdrawn && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => onTogglePublished(testimonial)}
                  disabled={busy}
                >
                  {testimonial.is_published ? 'Despublicar' : 'Publicar'}
                </button>
              )}
              {!withdrawn && consentGiven && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => onWithdraw(testimonial)}
                  disabled={busy}
                  aria-label="Retirar consentimiento"
                  title="Retirar consentimiento"
                >
                  <ShieldOff size={14} />
                </button>
              )}
              <button
                type="button"
                className="btn btn-ghost btn-sm text-(--color-rust)"
                onClick={() => onDelete(testimonial)}
                disabled={busy}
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
