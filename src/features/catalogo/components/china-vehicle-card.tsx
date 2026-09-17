'use client'

import { ImageOff, Gauge } from 'lucide-react'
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
import { CATALOG_BODY_STYLE_LABEL } from '@/features/cotizaciones/china/lib/catalog-vehicle-options'
import type { CatalogVehicleCard as Card } from '@/features/cotizaciones/types'

/** Card del grid del catálogo China: portada, título, modelo/año y precio FOB. */
export function ChinaVehicleCard({
  vehicle: v,
  visitedAt,
  isLastVisited,
  webVisibility,
  onOpen,
}: {
  vehicle: Card
  /** Timestamp de la última vez que se abrió, o `null`. Lo baja el listado. */
  visitedAt: number | null
  /** Si esta es la card del "último visto" de `catalog-china`. Lo baja el listado. */
  isLastVisited?: boolean
  /**
   * Estado de vitrina, resuelto por el listado. Publicar manda algo a
   * internet, así que el estado tiene que leerse desde la grilla y no sólo
   * abriendo la ficha.
   */
  webVisibility?: WebVisibility | undefined
  onOpen: () => void
}) {
  const visited = visitedAt != null

  return (
    <div
      className={cn(
        'overflow-hidden rounded-lg border transition-shadow hover:shadow-md',
        visited
          ? visitedCardClass(true)
          : 'border-(--color-line) bg-(--color-surface)',
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        className="block w-full text-left"
        aria-label={`Ver ${v.description}`}
      >
        <div className="relative aspect-[4/3] w-full bg-(--color-surface-2)">
          {v.images[0]?.url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={v.images[0].url}
              alt={v.description}
              className="h-full w-full object-cover"
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-(--color-ink-faint)">
              <ImageOff size={28} />
            </span>
          )}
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
            <span className="truncate">{v.description}</span>
          </p>
          <p className="truncate text-xs text-(--color-ink-faint)">
            {[v.model, v.year].filter(Boolean).join(' · ') || '—'}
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
            {fmtUsd(v.fob_usd)}
          </p>
          {(v.body_style != null || v.mileage_km != null) && (
            <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-xs text-(--color-ink-faint)">
              {v.body_style != null && (
                <span>{CATALOG_BODY_STYLE_LABEL[v.body_style]}</span>
              )}
              {v.mileage_km != null && (
                <span className="flex items-center gap-1">
                  <Gauge size={12} />
                  {v.mileage_km.toLocaleString('es-BO')} km
                </span>
              )}
            </div>
          )}
        </div>
      </button>
    </div>
  )
}
