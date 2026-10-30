'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { ShareModal } from '@/features/share/components/ShareModal'
import { resolveExportTemplate } from '@/features/cotizaciones/components/quote-export-template'
import { buildAccordionExportData } from '@/features/cotizaciones/lib/export-data'
import {
  buildAppraisalData,
  buildChinaAppraisalData,
  buildOfficeAppraisalData,
} from '@/features/cotizaciones/lib/quote-appraisal'
import { fetchQuoteAttachments } from '@/features/cotizaciones/queries/quote-attachments.client'
import {
  fetchQuoteDetailById,
  fetchQuoteFavoriteStatus,
} from '@/features/cotizaciones/queries/quote-detail.client'
import { useResolvedCardTemplate } from '@/features/cotizaciones/hooks/use-resolved-card-template'
import { useShareLinkedVehicle } from '@/features/cotizaciones/hooks/use-share-linked-vehicle'
import {
  deleteQuote,
  reportQuote,
  toggleQuoteFavorite,
} from '@/features/cotizaciones/actions'
import { useQuoteItemActions } from '@/features/cotizaciones/list/hooks/use-quote-item-actions'
import { ConfirmActionModal } from '@/features/cotizaciones/list/components/quote-item/confirm-action-modal'
import { ReportQuoteModal } from '@/features/cotizaciones/list/components/quote-item/report-quote-modal'
import { QuoteQuickDrawerFooter } from '@/features/cotizaciones/components/quote-quick-drawer/quote-quick-drawer-footer'
import { useLive } from '@/features/live/components/live-provider'
import type { QuoteAppraisalAttachment } from '@/features/share/lib/quote-appraisal'
import type { ExchangeMode, QuoteDetail } from '@/features/cotizaciones/types'
import {
  FALLBACK_QUOTE_EXCHANGE_LABELS,
  type QuoteExchangeLabels,
} from '@/features/configuracion/lib/quote-settings'

/**
 * Versión mínima (sin tabs) de `QuoteQuickDrawerBody`: trae por su cuenta el
 * `QuoteDetail` completo (las vistas que la montan solo tienen un resumen) y
 * reutiliza el mismo footer/hook/modales de acciones que el drawer principal,
 * para no reimplementar cada CTA.
 */
export function QuoteItemActionsPanel({
  quoteId,
  currentUserId,
  currentUserRole,
  exchangeMode,
  exchangeLabels,
  advisor,
  onDeleted,
}: {
  quoteId: string
  currentUserId?: string | undefined
  currentUserRole?: string | undefined
  /** Fallback cuando la cotización no trae `exchange_mode` propio. */
  exchangeMode?: ExchangeMode | undefined
  exchangeLabels?: QuoteExchangeLabels | undefined
  advisor?: { name: string | null; phone: string | null } | null | undefined
  onDeleted?: (() => void) | undefined
}) {
  const [quote, setQuote] = useState<QuoteDetail | null>(null)
  const [attachments, setAttachments] = useState<QuoteAppraisalAttachment[]>([])
  const [initialIsFav, setInitialIsFav] = useState(false)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let canceled = false
    Promise.all([
      fetchQuoteDetailById(quoteId),
      fetchQuoteAttachments(quoteId),
      fetchQuoteFavoriteStatus(quoteId),
    ]).then(([q, atts, isFav]) => {
      if (!canceled) {
        setQuote(q)
        setAttachments(atts)
        setInitialIsFav(isFav)
        setLoaded(true)
      }
    })
    return () => {
      canceled = true
    }
  }, [quoteId])

  if (!loaded) {
    return (
      <div className="flex justify-center py-3">
        <Loader2 size={16} className="animate-spin text-(--color-ink-faint)" />
      </div>
    )
  }

  if (!quote) {
    return null
  }

  return (
    <QuoteItemActionsPanelLoaded
      quote={quote}
      attachments={attachments}
      initialIsFav={initialIsFav}
      currentUserId={currentUserId}
      currentUserRole={currentUserRole}
      exchangeMode={exchangeMode}
      exchangeLabels={exchangeLabels}
      advisor={advisor}
      onDeleted={onDeleted}
    />
  )
}

function QuoteItemActionsPanelLoaded({
  quote,
  attachments,
  initialIsFav,
  currentUserId,
  currentUserRole,
  exchangeMode,
  exchangeLabels = FALLBACK_QUOTE_EXCHANGE_LABELS,
  advisor,
  onDeleted,
}: {
  quote: QuoteDetail
  attachments: QuoteAppraisalAttachment[]
  initialIsFav: boolean
  currentUserId?: string | undefined
  currentUserRole?: string | undefined
  exchangeMode?: ExchangeMode | undefined
  exchangeLabels?: QuoteExchangeLabels | undefined
  advisor?: { name: string | null; phone: string | null } | null | undefined
  onDeleted?: (() => void) | undefined
}) {
  const live = useLive()
  const [shareOpen, setShareOpen] = useState(false)
  const cardDefinition = useResolvedCardTemplate(quote)
  const { shareQuote, pending: shareVehiclePending } = useShareLinkedVehicle(
    quote,
    shareOpen,
  )

  const {
    confirming,
    setConfirming,
    actionSaving,
    isDeleted,
    localStatus,
    localFavCount,
    isFav,
    favLoading,
    handleConfirm,
    handleToggleFavorite,
    openConfirm,
    reporting,
    setReporting,
    reportReason,
    setReportReason,
    reportSaving,
    handleReport,
  } = useQuoteItemActions({
    quote,
    initialIsFav,
    onDelete: deleteQuote,
    onToggleFavorite: toggleQuoteFavorite,
    onReport: reportQuote,
  })

  useEffect(() => {
    if (isDeleted && onDeleted) {
      onDeleted()
    }
  }, [isDeleted, onDeleted])

  if (isDeleted) {
    return null
  }

  const resolvedExchangeMode = quote.exchange_mode ?? exchangeMode ?? 'both'
  const resolvedShowBob = quote.show_bob ?? true

  const appraisalOpts = {
    exchangeMode: resolvedExchangeMode,
    showBob: resolvedShowBob,
    attachments,
  }
  const appraisal =
    quote.import_source === 'china'
      ? buildChinaAppraisalData(quote, appraisalOpts)
      : quote.import_source === 'office'
        ? buildOfficeAppraisalData(quote, appraisalOpts)
        : buildAppraisalData(quote, appraisalOpts)

  const exportData = buildAccordionExportData(quote, {
    resolvedExchangeMode,
    advisorName: advisor?.name,
    live,
    cardDefinition,
    exchangeLabels,
  })

  const isAdminOrOwner =
    currentUserRole === 'owner' || currentUserRole === 'admin'
  const canDelete = currentUserId === quote.created_by || isAdminOrOwner
  const canReport =
    !!currentUserId &&
    currentUserId !== quote.created_by &&
    localStatus !== 'invalid'

  const titleText = quote.title ?? quote.vehicle?.name

  return (
    <>
      <QuoteQuickDrawerFooter
        quote={quote}
        appraisal={appraisal}
        resolvedExchangeMode={resolvedExchangeMode}
        hideShare={false}
        onShare={() => setShareOpen(true)}
        canDelete={canDelete}
        onDelete={() => openConfirm('delete')}
        canReport={canReport}
        onReport={() => {
          setReporting(true)
          setConfirming(null)
        }}
        isFav={isFav}
        favCount={localFavCount}
        favLoading={favLoading}
        onToggleFavorite={handleToggleFavorite}
      />

      <ShareModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        quote={shareQuote}
        linkedVehiclePending={shareVehiclePending}
        exportData={exportData}
        exportTemplate={resolveExportTemplate()}
        titleText={titleText}
        advisor={advisor}
      />

      <ConfirmActionModal
        confirming={confirming}
        onClose={() => setConfirming(null)}
        onConfirm={handleConfirm}
        saving={actionSaving}
      />

      <ReportQuoteModal
        open={reporting}
        onClose={() => {
          setReporting(false)
          setReportReason('')
        }}
        reason={reportReason}
        onReasonChange={setReportReason}
        onConfirm={handleReport}
        saving={reportSaving}
      />
    </>
  )
}
