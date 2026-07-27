'use client'

import Link from 'next/link'
import { Copy, Heart, Loader2, Share2 } from 'lucide-react'
import { QuoteAppraisalButton } from '@/features/share/components/quote-appraisal-modal'
import {
  buildChinaPrefillParams,
  buildUsaPrefillParams,
} from '@/features/cotizaciones/list/lib/prefill-params'
import type { QuoteAppraisalData } from '@/features/share/lib/quote-appraisal'
import type { ExchangeMode, QuoteDetail } from '@/features/cotizaciones/types'

/**
 * Acciones del detalle: "Compartir" es la principal (la que más se usa al
 * cerrar una cotización con el cliente); "Cotizar de nuevo" y "Descargar PDF"
 * son secundarias. El favorito queda aparte, a la derecha. La moderación vive
 * en su propia tab.
 */
export function QuoteQuickDrawerFooter({
  quote,
  appraisal,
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
      <div className="flex flex-1 flex-wrap items-center gap-2">
        {!hideShare && (
          <button
            type="button"
            onClick={onShare}
            className="btn btn-copper btn-md gap-1.5"
          >
            <Share2 size={16} /> Compartir
          </button>
        )}

        {onRequote ? (
          <button
            type="button"
            onClick={() => onRequote(prefillParams)}
            className="btn btn-secondary gap-1"
          >
            <Copy size={14} />
          </button>
        ) : (
          <Link
            href={`/cotizaciones/nuevo?${prefillParams.toString()}`}
            {...(onNavigate ? { onClick: onNavigate } : {})}
            className="btn btn-secondary gap-1"
          >
            <Copy size={14} />
          </Link>
        )}

        <QuoteAppraisalButton data={appraisal} />
      </div>

      <button
        type="button"
        onClick={onToggleFavorite}
        disabled={favLoading}
        title={isFav ? 'Quitar de favoritos' : 'Agregar a favoritos'}
        className={`btn btn-icon gap-1 ${isFav ? 'text-(--color-rust)' : ''}`}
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
