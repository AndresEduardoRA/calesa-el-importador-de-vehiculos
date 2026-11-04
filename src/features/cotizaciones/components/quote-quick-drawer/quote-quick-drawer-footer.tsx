'use client'

import Link from 'next/link'
import {
  Copy,
  ExternalLink,
  Flag,
  Heart,
  Loader2,
  Pencil,
  Share2,
  Trash2,
} from 'lucide-react'
import { QuoteAppraisalButton } from '@/features/share/components/quote-appraisal-modal'
import { prefillParamsForQuote } from '@/features/cotizaciones/list/lib/prefill-params'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { withReturnTo } from '@/lib/return-to'
import type { QuoteAppraisalData } from '@/features/share/lib/quote-appraisal'
import type { ExchangeMode, QuoteDetail } from '@/features/cotizaciones/types'

/**
 * Acciones del detalle: "Compartir" es la principal (la que más se usa al
 * cerrar una cotización con el cliente); "Cotizar de nuevo" y "Descargar PDF"
 * son secundarias. El favorito queda aparte, a la derecha. La moderación vive
 * en su propia tab.
 *
 * "Eliminar" también vive aquí (y no solo en la tab de moderación, que aparece
 * de forma condicional) porque es la acción que la RPC `delete_quote` autoriza
 * al creador de la cotización, no solo a admin/owner.
 */
export function QuoteQuickDrawerFooter({
  quote,
  appraisal,
  resolvedExchangeMode,
  hideShare,
  onShare,
  pairSibling = null,
  onRequote,
  canEdit = false,
  canDelete = false,
  onDelete,
  canReport = false,
  onReport,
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
  /** La otra versión de una pareja dealer 20/40, si la superficie la tiene: «Cotizar de nuevo» lleva los dos lados. */
  pairSibling?: QuoteDetail | null | undefined
  /**
   * Preventa: autor o admin/owner. Final: sólo admin/owner. Lo decide el body,
   * espejando la policy `"quotes: editar"` y el trigger de inmutabilidad.
   */
  canEdit?: boolean | undefined
  /** Espeja la RPC `delete_quote`: creador de la cotización o admin/owner. */
  canDelete?: boolean | undefined
  onDelete?: (() => void) | undefined
  /** Cualquiera menos el creador, y solo si la cotización no está invalidada. */
  canReport?: boolean | undefined
  onReport?: (() => void) | undefined
  onRequote?: ((params: URLSearchParams) => void) | undefined
  isFav: boolean
  favCount: number
  favLoading: boolean
  onToggleFavorite: () => void
}) {
  // Una pareja dealer 20/40 se recotiza entera: la hermana trae el otro transporte y el otro export.
  const prefillParams = prefillParamsForQuote(
    quote,
    resolvedExchangeMode,
    pairSibling ?? null,
  )

  // Este footer se monta en cinco superficies (listado, ficha de lead, panel de
  // acciones, tab Historial y detalle de vehículo). En vez de que cada una
  // pase su destino, se anota la URL de la pantalla actual: al guardar, el
  // cotizador vuelve exactamente aquí, con su drawer y sus filtros.
  const returnTo = useCurrentReturnTo()

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex flex-1 flex-wrap items-center gap-2">
        {!hideShare && (
          <button
            type="button"
            onClick={onShare}
            title="Compartir cotización"
            className="btn btn-copper btn-md gap-1.5"
          >
            <Share2 size={16} /> Compartir
          </button>
        )}

        {canEdit ? (
          <Link
            href={withReturnTo(`/cotizaciones/${quote.id}/editar`, returnTo)}
            title="Editar cotización"
            className="btn btn-secondary gap-1"
          >
            <Pencil size={16} /> Editar
          </Link>
        ) : (
          // Mismo destino que "Editar" (no hay ruta de detalle de solo
          // lectura, ver README de cotizaciones) para quien puede LEER la
          // cotización pero no editarla — sin este link no tenía ninguna
          // forma de llegar a la página completa desde este drawer. Nace
          // para el botón "ver ficha completa" que pide el chat, pero
          // beneficia a las otras cuatro superficies que montan este footer.
          <Link
            href={withReturnTo(`/cotizaciones/${quote.id}/editar`, returnTo)}
            title="Ver ficha completa"
            className="btn btn-secondary gap-1"
          >
            <ExternalLink size={16} /> Ver ficha completa
          </Link>
        )}

        {onRequote ? (
          <button
            type="button"
            title="Cotizar de nuevo"
            onClick={() => onRequote(prefillParams)}
            className="btn btn-secondary gap-1"
          >
            <Copy size={14} />
          </button>
        ) : (
          // Sin `onClick` que cierre el detalle: cerrarlo escribe en la URL
          // (el drawer vive en `?quote=`) y ese write, que nuqs aplica en un
          // tick posterior sobre `location.pathname`, pisaba la navegación del
          // Link. La navegación desmonta el drawer por sí sola, y el param
          // queda en la entrada anterior del historial: volver con Back reabre
          // la cotización donde estaba.
          <Link
            href={withReturnTo(
              `/cotizaciones/nuevo?${prefillParams.toString()}`,
              returnTo,
            )}
            className="btn btn-secondary gap-1"
            title="Cotizar de nuevo"
          >
            <Copy size={14} />
          </Link>
        )}

        <QuoteAppraisalButton data={appraisal} />

        {canReport && onReport && (
          <button
            type="button"
            onClick={onReport}
            title="Reportar cotización"
            className="btn btn-secondary gap-1"
          >
            <Flag size={14} />
          </button>
        )}

        {canDelete && onDelete && (
          <button
            type="button"
            onClick={onDelete}
            title="Eliminar cotización"
            className="btn btn-secondary gap-1 text-(--color-rust)"
          >
            <Trash2 size={14} />
          </button>
        )}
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
