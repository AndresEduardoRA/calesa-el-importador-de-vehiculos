'use client'

import { ImageOff, MapPin, Gauge } from 'lucide-react'
import { cn, fmtUsd } from '@/lib/utils'
import {
  VisitedBadge,
  VisitedDot,
  visitedCardClass,
  visitedTitleClass,
} from '@/components/ui/visited'
import {
  PublishedBadge,
  type WebVisibility,
} from '@/components/ui/publish-to-web'
import type {
  OfficeStatus,
  OfficeVehicleCard as Card,
} from '@/features/catalogo/types'
import {
  OFFICE_STATUS_LABEL,
  OFFICE_STATUS_OVERLAY_CLASS,
} from '@/features/catalogo/lib/office-status'

/** Card del grid del catálogo Oficina: portada, título, precio y estado. */
export function OfficeVehicleCard({
  vehicle: v,
  visitedAt,
  isLastVisited,
  webVisibility,
  onOpen,
}: {
  vehicle: Card
  /** Timestamp de la última vez que se abrió, o `null`. Lo baja el listado. */
  visitedAt: number | null
  /** Si esta es la card del "último visto" de `catalog-office`. Lo baja el listado. */
  isLastVisited?: boolean
  /**
   * Estado de vitrina, resuelto por el listado. Va en la grilla y no sólo
   * adentro de la ficha: publicar manda algo a internet y tiene que leerse de
   * un vistazo.
   */
  webVisibility?: WebVisibility | undefined
  onOpen: () => void
}) {
  const cover = v.images[0]?.url
  const status = (v.status as OfficeStatus) ?? 'available'
  const visited = visitedAt != null

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-lg border transition-shadow hover:shadow-md',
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
              OFFICE_STATUS_OVERLAY_CLASS[status],
            )}
          >
            {OFFICE_STATUS_LABEL[status]}
          </span>
          {/* `is_active` es el catálogo INTERNO (si el asesor lo ve al
              cotizar), no la vitrina web — que ahora tiene su propio badge
              abajo. Decirle "Sin publicar" a esto era el nombre equivocado el
              día que publicar de verdad existe. */}
          {!v.is_active && (
            <span className="absolute right-2 top-2 rounded bg-black/60 px-1.5 py-0.5 text-[0.65rem] font-semibold text-white">
              Inactivo
            </span>
          )}
          {visitedAt != null && (
            <span className="absolute bottom-2 left-2">
              <VisitedBadge at={visitedAt} last={isLastVisited} onImage />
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
          {webVisibility && (
            <div className="pt-1">
              <PublishedBadge
                visibility={webVisibility}
                className="!text-[0.65rem]"
              />
            </div>
          )}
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
    </div>
  )
}
