'use client'

import { Loader2, Pencil, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { LinkedVehicle } from '@/features/cotizaciones/usa/types'
import type { ScrapingStatus } from '@/features/cotizaciones/stores/scraping-store'

/** Tarjeta del vehículo ya vinculado (con acciones editar/desvincular). */
export function LinkedVehicleCard({
  linkedVehicle,
  vehicleIncomplete,
  onRetryImages,
  scrapingStatus,
  onEditVehicle,
  onUnlinkVehicle,
}: {
  linkedVehicle: LinkedVehicle
  vehicleIncomplete?: boolean | undefined
  onRetryImages?: (() => void) | undefined
  scrapingStatus: ScrapingStatus
  onEditVehicle: () => void
  onUnlinkVehicle: () => void
}) {
  return (
    <div className="mt-3 flex items-start gap-3 rounded-lg border border-(--color-line) p-3">
      {linkedVehicle.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={linkedVehicle.image_url}
          alt=""
          className="h-16 w-24 shrink-0 rounded-md object-cover"
        />
      ) : onRetryImages && scrapingStatus !== 'loading' ? (
        <button
          type="button"
          onClick={onRetryImages}
          className="flex h-16 w-24 shrink-0 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-orange-300 bg-orange-50 text-[10px] text-orange-500 hover:bg-orange-100 dark:border-orange-700 dark:bg-orange-900/10"
          title="Reintentar carga de imágenes"
        >
          <Loader2 size={14} />
          Sin imagen
        </button>
      ) : null}
      <div className="flex-1 min-w-0">
        <p className="truncate text-xs text-(--color-ink-soft)">
          Vinculado · Lote {linkedVehicle.lot}
        </p>
        <p className="mt-0.5 text-xs text-(--color-ink-faint)">
          El título es editable arriba. El ID del vehículo se mantiene.
        </p>
        {vehicleIncomplete && (
          <p className="mt-1 flex items-center gap-1 text-xs font-medium text-orange-500">
            <span className="h-1.5 w-1.5 rounded-full bg-orange-500" />
            Faltan datos del vehículo
          </p>
        )}
      </div>
      <div className="flex shrink-0 gap-1">
        <button
          type="button"
          onClick={onEditVehicle}
          className={cn(
            'btn btn-ghost btn-sm relative',
            vehicleIncomplete && 'text-orange-500',
          )}
          title={
            vehicleIncomplete
              ? 'Editar vehículo (faltan datos)'
              : 'Editar vehículo'
          }
        >
          <Pencil size={14} />
          {vehicleIncomplete && (
            <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-orange-500 ring-1 ring-(--color-surface)" />
          )}
        </button>
        <button
          type="button"
          onClick={onUnlinkVehicle}
          className="btn btn-ghost btn-sm"
          title="Desvincular"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  )
}
