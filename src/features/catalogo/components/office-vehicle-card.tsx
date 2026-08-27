'use client'

import { ImageOff, MapPin, Gauge, Pencil, Trash2 } from 'lucide-react'
import { cn, fmtUsd } from '@/lib/utils'
import {
  VisitedBadge,
  VisitedDot,
  visitedCardClass,
  visitedTitleClass,
} from '@/components/ui/visited'
import type {
  OfficeStatus,
  OfficeVehicleCard as Card,
} from '@/features/catalogo/types'

const STATUS_LABEL: Record<OfficeStatus, string> = {
  available: 'Disponible',
  reserved: 'Reservado',
  sold: 'Vendido',
  withdrawn: 'Retirado',
}

const STATUS_CLASS: Record<OfficeStatus, string> = {
  available: 'bg-emerald-500/15 text-emerald-600',
  reserved: 'bg-amber-500/15 text-amber-600',
  sold: 'bg-(--color-ink-faint)/15 text-(--color-ink-faint)',
  withdrawn: 'bg-(--color-rust)/15 text-(--color-rust)',
}

/** Card del grid del catálogo Oficina: portada, título, precio y estado. */
export function OfficeVehicleCard({
  vehicle: v,
  canManage,
  visitedAt,
  isLastVisited,
  onOpen,
  onEdit,
  onDelete,
}: {
  vehicle: Card
  canManage: boolean
  /** Timestamp de la última vez que se abrió, o `null`. Lo baja el listado. */
  visitedAt: number | null
  /** Si esta es la card del "último visto" de `catalog-office`. Lo baja el listado. */
  isLastVisited?: boolean
  onOpen: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const cover = v.images[0]?.url
  const status = (v.status as OfficeStatus) ?? 'available'
  const visited = visitedAt != null

  return (
    <div
      className={cn(
        'group relative overflow-hidden rounded-lg border transition-shadow hover:shadow-md',
        visited
          ? visitedCardClass(true)
          : 'border-(--color-line) bg-(--color-surface)',
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        className="block w-full text-left"
        aria-label={`Ver ${v.title}`}
      >
        <div className="relative aspect-[4/3] w-full bg-(--color-surface-2)">
          {cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={cover}
              alt={v.title}
              className="h-full w-full object-cover"
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-(--color-ink-faint)">
              <ImageOff size={28} />
            </span>
          )}
          <span
            className={cn(
              'absolute left-2 top-2 rounded px-1.5 py-0.5 text-[0.65rem] font-semibold',
              STATUS_CLASS[status],
            )}
          >
            {STATUS_LABEL[status]}
          </span>
          {!v.is_active && (
            <span className="absolute right-2 top-2 rounded bg-black/60 px-1.5 py-0.5 text-[0.65rem] font-semibold text-white">
              Sin publicar
            </span>
          )}
          {visitedAt != null && (
            <span className="absolute bottom-2 left-2">
              <VisitedBadge at={visitedAt} last={isLastVisited} />
            </span>
          )}
        </div>

        <div className="space-y-1 p-3">
          <p
            className={cn(
              'flex min-w-0 items-center gap-1.5 text-sm font-semibold',
              visitedTitleClass(visited),
            )}
          >
            {visited && <VisitedDot />}
            <span className="truncate">{v.title}</span>
          </p>
          <p className="truncate text-xs text-(--color-ink-faint)">
            {[v.brand, v.model, v.year].filter(Boolean).join(' · ')}
          </p>
          <p className="tabular pt-1 text-base font-bold text-(--color-copper)">
            {fmtUsd(v.price_usd)}
          </p>
          <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-xs text-(--color-ink-faint)">
            {v.mileage_km != null && (
              <span className="flex items-center gap-1">
                <Gauge size={12} />
                {v.mileage_km.toLocaleString('es-BO')} km
              </span>
            )}
            {v.location && (
              <span className="flex items-center gap-1">
                <MapPin size={12} />
                {v.location}
              </span>
            )}
          </div>
        </div>
      </button>

      {canManage && (
        <div className="absolute right-2 bottom-2 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
          <button
            type="button"
            onClick={onEdit}
            title="Editar"
            className="flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white hover:bg-(--color-copper)"
          >
            <Pencil size={13} />
          </button>
          <button
            type="button"
            onClick={onDelete}
            title="Eliminar"
            className="flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white hover:bg-red-600"
          >
            <Trash2 size={13} />
          </button>
        </div>
      )}
    </div>
  )
}
