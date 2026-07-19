'use client'

import { FileText, Loader2, PenLine } from 'lucide-react'
import { isCopartUrl } from '@/features/cotizaciones/usa/utils/url'
import type { LinkedVehicle } from '@/features/cotizaciones/usa/types'
import type { ScrapingStatus } from '@/features/cotizaciones/stores/scraping-store'

/** Paneles de feedback del scraping: URL detectada, cargando, error y parcial. */
export function ScrapingFeedback({
  isUrl,
  linkedVehicle,
  pendingAuctionUrl,
  onStartScraping,
  onOpenManual,
  onWriteTitleOnly,
  scrapingStatus,
  scrapingError,
  retryCountdown,
  onRetryAll,
  onRetryInfo,
  onRetryImages,
  scrapingPartial,
}: {
  isUrl: boolean
  linkedVehicle: LinkedVehicle | null
  pendingAuctionUrl: string | null
  onStartScraping: () => void
  onOpenManual: () => void
  onWriteTitleOnly: () => void
  scrapingStatus: ScrapingStatus
  scrapingError?: string | null | undefined
  retryCountdown: number
  onRetryAll?: (() => void) | undefined
  onRetryInfo?: (() => void) | undefined
  onRetryImages?: (() => void) | undefined
  scrapingPartial?: boolean | undefined
}) {
  return (
    <>
      {/* URL detectada */}
      {isUrl && !linkedVehicle && pendingAuctionUrl && (
        <div className="mt-3 rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3 space-y-2">
          {isCopartUrl(pendingAuctionUrl) ? (
            <>
              <p className="text-sm text-(--color-ink-soft)">
                Link de Copart detectado — ¿cómo quieres importar el vehículo?
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onStartScraping}
                  className="btn btn-copper btn-sm gap-1.5"
                >
                  <FileText size={13} />
                  Importar datos de Copart
                </button>
                <button
                  type="button"
                  onClick={onOpenManual}
                  className="btn btn-ghost btn-sm gap-1.5"
                >
                  <PenLine size={13} />
                  Crear manualmente
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-(--color-rust)">
                Solo se soporta Copart para importar vehículos automáticamente.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onWriteTitleOnly}
                  className="btn btn-ghost btn-sm"
                >
                  Escribir solo el título
                </button>
                <button
                  type="button"
                  onClick={onOpenManual}
                  className="btn btn-ghost btn-sm gap-1.5"
                >
                  <PenLine size={13} />
                  Crear manualmente
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Estado scraping */}
      {scrapingStatus === 'loading' && (
        <div className="mt-3 flex items-center gap-2 text-sm text-(--color-ink-soft)">
          <Loader2 size={13} className="animate-spin" />
          Importando desde Copart…
        </div>
      )}
      {scrapingStatus === 'error' && (
        <div className="mt-3 rounded-lg border border-(--color-rust)/30 bg-(--color-rust)/5 p-3 space-y-3">
          <p className="text-sm font-medium text-(--color-rust)">
            {scrapingError ?? 'No se pudo importar el vehículo.'}
          </p>
          {retryCountdown > 0 ? (
            <p className="text-xs text-(--color-ink-faint)">
              Reintentar disponible en {retryCountdown}s…
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {onRetryAll && (
                <button
                  type="button"
                  onClick={onRetryAll}
                  className="btn btn-copper btn-sm gap-1.5"
                >
                  <Loader2 size={12} className="hidden" />
                  Reintentar todo
                </button>
              )}
              {onRetryInfo && (
                <button
                  type="button"
                  onClick={onRetryInfo}
                  className="btn btn-ghost btn-sm gap-1.5"
                >
                  Solo información
                </button>
              )}
              {onRetryImages && (
                <button
                  type="button"
                  onClick={onRetryImages}
                  className="btn btn-ghost btn-sm gap-1.5"
                >
                  Solo imágenes
                </button>
              )}
            </div>
          )}
          <div className="flex flex-wrap gap-2 border-t border-(--color-rust)/20 pt-2">
            <button
              type="button"
              onClick={onWriteTitleOnly}
              className="btn btn-ghost btn-sm"
            >
              Escribir solo el título
            </button>
            <button
              type="button"
              onClick={onOpenManual}
              className="btn btn-ghost btn-sm gap-1.5"
            >
              <PenLine size={13} />
              Crear manualmente
            </button>
          </div>
        </div>
      )}
      {/* Partial: info OK but images failed */}
      {scrapingStatus === 'done' && scrapingPartial && !linkedVehicle && (
        <div className="mt-3 rounded-lg border border-orange-300/50 bg-orange-50/50 px-3 py-2 text-xs text-orange-700 dark:border-orange-700/40 dark:bg-orange-900/10 dark:text-orange-400">
          Información importada, pero no se cargaron las imágenes.{' '}
          {onRetryImages && retryCountdown === 0 && (
            <button
              type="button"
              onClick={onRetryImages}
              className="underline hover:no-underline"
            >
              Reintentar imágenes
            </button>
          )}
        </div>
      )}
    </>
  )
}
