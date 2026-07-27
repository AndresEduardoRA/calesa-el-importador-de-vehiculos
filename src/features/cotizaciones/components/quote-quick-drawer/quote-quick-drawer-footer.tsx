'use client'

import Link from 'next/link'
import { Copy, Heart, Loader2, Share2 } from 'lucide-react'
import { QuoteAppraisalButton } from '@/features/share/components/quote-appraisal-modal'
import { QuoteDownloadButton } from '@/features/share/components/quote-download-button'
import { QuoteExportCard } from '@/features/cotizaciones/usa/components/quote/client-quote-result-image'
import {
  buildChinaPrefillParams,
  buildUsaPrefillParams,
} from '@/features/cotizaciones/list/lib/prefill-params'
import type { QuoteAppraisalData } from '@/features/share/lib/quote-appraisal'
import type { QuoteExportData } from '@/features/share/quote-export'
import type { ExchangeMode, QuoteDetail } from '@/features/cotizaciones/types'

/**
 * Acciones primarias del detalle: avalúo, compartir, cotizar de nuevo,
 * descargar y favorito. La moderación vive en su propia tab.
 */
export function QuoteQuickDrawerFooter({
  quote,
  appraisal,
  exportData,
  resolvedExchangeMode,
  hideShare,
  onShare,
  onRequote,
  onNavigate,
  isFav,
  favCount,
  favLoading,
  onToggleFavorite,
}: {
  quote: QuoteDetail
  appraisal: QuoteAppraisalData
  exportData: QuoteExportData
  resolvedExchangeMode: ExchangeMode
  hideShare: boolean
  onShare: () => void
  onRequote?: ((params: URLSearchParams) => void) | undefined
  /** Cierra el detalle al navegar fuera (el drawer lo usa para "Cotizar de nuevo"). */
  onNavigate?: (() => void) | undefined
  isFav: boolean
  favCount: number
  favLoading: boolean
  onToggleFavorite: () => void
}) {
  const prefillParams =
    quote.import_source === 'china'
      ? buildChinaPrefillParams(quote, resolvedExchangeMode)
      : buildUsaPrefillParams(quote, resolvedExchangeMode)

  return (
    <div className="flex flex-wrap items-center gap-2">
      <QuoteAppraisalButton data={appraisal} />

      {!hideShare && (
        <button
          type="button"
          onClick={onShare}
          className="btn btn-primary btn-sm gap-1"
        >
          <Share2 size={15} /> Compartir
        </button>
      )}

      {onRequote ? (
        <button
          type="button"
          onClick={() => onRequote(prefillParams)}
          className="btn btn-secondary btn-sm gap-1"
        >
          <Copy size={15} /> Cotizar de nuevo
        </button>
      ) : (
        <Link
          href={`/cotizaciones/nuevo?${prefillParams.toString()}`}
          {...(onNavigate ? { onClick: onNavigate } : {})}
          className="btn btn-secondary btn-sm gap-1"
        >
          <Copy size={15} /> Cotizar de nuevo
        </Link>
      )}

      <QuoteDownloadButton data={exportData} template={QuoteExportCard} />

      <button
        type="button"
        onClick={onToggleFavorite}
        disabled={favLoading}
        title={isFav ? 'Quitar de favoritos' : 'Agregar a favoritos'}
        className={`btn btn-icon ml-auto gap-1 ${isFav ? 'text-(--color-rust)' : ''}`}
      >
        {favLoading ? (
          <Loader2 size={15} className="animate-spin" />
        ) : (
          <Heart size={15} fill={isFav ? 'currentColor' : 'none'} />
        )}
        {favCount > 0 && (
          <span className="text-xs tabular-nums">{favCount}</span>
        )}
      </button>
    </div>
  )
}
