'use client'

import { Eye, FileClock, Loader2, Pencil, User2, X } from 'lucide-react'
import { cn, relativeTime } from '@/lib/utils'
import type { LinkedVehicle } from '@/features/cotizaciones/usa/types'
import type { ScrapingStatus } from '@/features/cotizaciones/stores/scraping-store'
import type { DeliveredWarning } from './types'

/**
 * Tarjeta del vehículo ya vinculado (con acciones editar/desvincular). Si el
 * vehículo ya tiene una cotización entregada, el aviso vive dentro de esta
 * misma card (no suelto), junto a la info del vehículo.
 */
export function LinkedVehicleCard({
  linkedVehicle,
  vehicleIncomplete,
  onRetryImages,
  scrapingStatus,
  onEditVehicle,
  onUnlinkVehicle,
  deliveredWarning,
}: {
  linkedVehicle: LinkedVehicle
  vehicleIncomplete?: boolean | undefined
  onRetryImages?: (() => void) | undefined
  scrapingStatus: ScrapingStatus
  onEditVehicle: () => void
  onUnlinkVehicle: () => void
  deliveredWarning?: DeliveredWarning | null | undefined
}) {
  return (
    <div
      className={cn(
        'space-y-3 rounded-lg border p-3',
        deliveredWarning
          ? 'border-amber-300/70 dark:border-amber-700/50'
          : 'border-(--color-copper) ring-1 ring-(--color-copper)',
      )}
    >
      <div className="flex items-start gap-3">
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
          <p className="truncate text-xs font-medium text-(--color-copper)">
            Seleccionado
          </p>
          <p className="mt-0.5 text-xs text-(--color-ink-faint)">
            {linkedVehicle.lot}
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

      {deliveredWarning && (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-amber-300/70 bg-amber-50 px-3 py-2 text-sm dark:border-amber-700/50 dark:bg-amber-900/20">
          <FileClock
            size={16}
            className="shrink-0 text-amber-600 dark:text-amber-400"
          />
          <div className="min-w-0 flex-1">
            <p className="font-medium text-amber-800 dark:text-amber-200">
              Ya tiene una cotización entregada.
            </p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-amber-700 dark:text-amber-300/90">
              <User2 size={12} className="shrink-0" />
              <span>Por {deliveredWarning.author}</span>
              <span>·</span>
              <span>{relativeTime(deliveredWarning.createdAt)}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={deliveredWarning.onPreview}
            className="btn btn-secondary btn-sm shrink-0"
          >
            <Eye size={14} />
            Previsualizar
          </button>
        </div>
      )}
    </div>
  )
}
