'use client'

import Link from 'next/link'
import {
  Copy,
  Eye,
  Flag,
  Heart,
  Loader2,
  RotateCcw,
  Share2,
  ShieldX,
  Trash2,
} from 'lucide-react'
import { QuoteDownloadButton } from '@/features/share/components/quote-download-button'
import { QuoteExportCard } from '@/features/cotizaciones/usa/components/quote/client-quote-result-image'
import type { QuoteExportData } from '@/features/share/quote-export'

/** Barra de acciones del ítem expandido (compartir, cotizar de nuevo, moderación). */
export function QuoteAccordionActions({
  hideShare,
  onShare,
  onRequote,
  requoteParams,
  prefillHref,
  quoteId,
  exportData,
  hasToggleFavorite,
  onToggleFavorite,
  favLoading,
  isFav,
  localFavCount,
  hasReport,
  onOpenReport,
  localStatus,
  currentUserId,
  createdBy,
  hasInvalidate,
  hasReactivate,
  hasDelete,
  isAdminOrOwner,
  canDelete,
  openConfirm,
}: {
  hideShare: boolean
  onShare: () => void
  onRequote?: ((params: URLSearchParams) => void) | undefined
  requoteParams: URLSearchParams
  prefillHref: string
  quoteId: string
  exportData: QuoteExportData
  hasToggleFavorite: boolean
  onToggleFavorite: () => void
  favLoading: boolean
  isFav: boolean
  localFavCount: number
  hasReport: boolean
  onOpenReport: () => void
  localStatus: string
  currentUserId?: string | undefined
  createdBy: string
  hasInvalidate: boolean
  hasReactivate: boolean
  hasDelete: boolean
  isAdminOrOwner: boolean
  canDelete: boolean
  openConfirm: (action: 'invalidate' | 'reactivate' | 'delete') => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-(--color-line) p-4">
      {/* Primary actions */}
      <div className="flex flex-1 flex-wrap items-center gap-2">
        {!hideShare && (
          <button
            type="button"
            onClick={onShare}
            className="btn btn-primary btn-md"
          >
            <Share2 size={15} />
            Compartir
          </button>
        )}

        {onRequote ? (
          <button
            type="button"
            onClick={() => onRequote(requoteParams)}
            className="btn btn-secondary btn-md"
          >
            <Copy size={15} />
            Cotizar de nuevo
          </button>
        ) : (
          <Link href={prefillHref} className="btn btn-secondary btn-md">
            <Copy size={15} />
            Cotizar de nuevo
          </Link>
        )}

        <div className="flex justify-end">
          <Link
            href={`/cotizaciones/${quoteId}`}
            className="btn btn-secondary btn-md"
          >
            <Eye size={14} /> Ver detalle
          </Link>
        </div>

        <QuoteDownloadButton data={exportData} template={QuoteExportCard} />

        {hasToggleFavorite && (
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
            {localFavCount > 0 && (
              <span className="text-xs tabular-nums">{localFavCount}</span>
            )}
          </button>
        )}
      </div>

      {/* Admin actions */}
      <div className="flex items-center gap-1 border-l border-(--color-line) pl-3">
        {hasReport &&
          localStatus !== 'invalid' &&
          currentUserId !== createdBy && (
            <button
              type="button"
              title="Reportar"
              aria-label="Reportar"
              onClick={onOpenReport}
              className="btn btn-icon btn-icon-danger"
            >
              <Flag size={15} />
            </button>
          )}

        {hasInvalidate && isAdminOrOwner && localStatus !== 'invalid' && (
          <button
            type="button"
            title="Invalidar"
            aria-label="Invalidar"
            onClick={() => openConfirm('invalidate')}
            className="btn btn-icon"
          >
            <ShieldX size={15} />
          </button>
        )}

        {hasReactivate && isAdminOrOwner && localStatus === 'invalid' && (
          <button
            type="button"
            title="Reactivar"
            aria-label="Reactivar"
            onClick={() => openConfirm('reactivate')}
            className="btn btn-icon"
          >
            <RotateCcw size={15} />
          </button>
        )}

        {hasDelete && canDelete && (
          <button
            type="button"
            title="Eliminar"
            aria-label="Eliminar"
            onClick={() => openConfirm('delete')}
            className="btn btn-icon btn-icon-danger"
          >
            <Trash2 size={15} />
          </button>
        )}
      </div>
    </div>
  )
}
