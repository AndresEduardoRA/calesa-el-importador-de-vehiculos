'use client'

import { useState } from 'react'
import { useLive } from '@/features/live/components/live-provider'
import { ShareModal } from '@/features/share/components/ShareModal'
import { QuoteExportCard } from '@/features/cotizaciones/usa/components/quote/client-quote-result-image'
import type {
  ActionResult,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'
import {
  buildChinaPrefillParams,
  buildUsaPrefillParams,
} from '@/features/cotizaciones/list/lib/prefill-params'
import { buildAccordionExportData } from '@/features/cotizaciones/usa/lib/export-data'
import { useQuoteItemActions } from '@/features/cotizaciones/list/hooks/use-quote-item-actions'
import { QuoteAccordionSummary } from './quote-accordion-summary'
import { QuoteAccordionActions } from './quote-accordion-actions'
import { ConfirmActionModal } from './confirm-action-modal'
import { ReportQuoteModal } from './report-quote-modal'
import { QuoteComments } from './quote-comments'

export function QuoteAccordionItem({
  quote,
  currentUserId,
  currentUserRole,
  onReport,
  onInvalidate,
  onReactivate,
  onDelete,
  hideShare = false,
  onRequote,
  exchangeMode,
  onToggleFavorite,
  initialIsFav,
  advisor,
}: {
  quote: QuoteWithLinks
  currentUserId?: string | undefined
  currentUserRole?: string | undefined
  onReport?:
    ((quoteId: string, reason: string | null) => ActionResult) | undefined
  onInvalidate?: ((quoteId: string) => ActionResult) | undefined
  onReactivate?: ((quoteId: string) => ActionResult) | undefined
  onDelete?: ((quoteId: string) => ActionResult) | undefined
  /** Oculta el botón "Compartir" y su modal (p. ej. previsualización en el wizard). */
  hideShare?: boolean
  onRequote?: (params: URLSearchParams) => void
  /** Fallback cuando la cotización no tiene exchange_mode propio (p. ej. cotizaciones antiguas). */
  exchangeMode?: 'official' | 'blue' | 'both' | undefined
  onToggleFavorite?: (quoteId: string) => Promise<{
    ok?: boolean
    favorited?: boolean
    count?: number
    error?: string
  }>
  initialIsFav?: boolean
  /** Usuario actual (asesor) — se usa como "Asesor" en el texto/imagen compartible, no el creador. */
  advisor?: { name: string | null; phone: string | null } | null | undefined
}) {
  const [expanded, setExpanded] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const live = useLive()

  const {
    reporting,
    setReporting,
    reportReason,
    setReportReason,
    reportSaving,
    confirming,
    setConfirming,
    actionSaving,
    localStatus,
    isDeleted,
    localFavCount,
    isFav,
    favLoading,
    handleConfirm,
    handleToggleFavorite,
    openConfirm,
    handleReport,
  } = useQuoteItemActions({
    quote,
    onReport,
    onInvalidate,
    onReactivate,
    onDelete,
    onToggleFavorite,
    initialIsFav,
  })

  const isChina = quote.import_source === 'china'
  // La cotización manda; `exchangeMode` (prop) sólo cubre cotizaciones antiguas sin valor propio.
  const resolvedExchangeMode = quote.exchange_mode ?? exchangeMode ?? 'both'

  const titleText = quote.title ?? quote.vehicle?.name
  const shareTitle = titleText ?? 'Cotización'

  const exportData = buildAccordionExportData(quote, {
    resolvedExchangeMode,
    advisorName: advisor?.name,
    live,
  })

  if (isDeleted) {
    return null
  }

  const isAdminOrOwner =
    currentUserRole === 'owner' || currentUserRole === 'admin'
  const canDelete = currentUserId === quote.created_by || isAdminOrOwner

  const prefillParams = isChina
    ? buildChinaPrefillParams(quote, resolvedExchangeMode)
    : buildUsaPrefillParams(quote, resolvedExchangeMode)
  const prefillHref = `/cotizaciones/nuevo?${prefillParams.toString()}`

  return (
    <>
      {/* ── Accordion item ── */}
      <div
        className="card overflow-hidden p-0"
        style={{
          borderLeft:
            localStatus === 'active'
              ? '3px solid var(--color-pine)'
              : localStatus === 'reported'
                ? '3px solid var(--color-amber)'
                : localStatus === 'invalid'
                  ? '3px solid var(--color-rust)'
                  : undefined,
        }}
      >
        <QuoteAccordionSummary
          quote={quote}
          expanded={expanded}
          onToggle={() => setExpanded((v) => !v)}
          localStatus={localStatus}
          titleText={titleText}
          isChina={isChina}
          resolvedExchangeMode={resolvedExchangeMode}
          live={live}
          localFavCount={localFavCount}
          isFav={isFav}
          isAdminOrOwner={isAdminOrOwner}
        />

        {/* Expandable content (smooth height animation via grid-rows) */}
        <div
          className={`grid transition-[grid-template-rows] duration-300 ease-out ${
            expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
          }`}
        >
          <div className="overflow-hidden">
            <QuoteAccordionActions
              hideShare={hideShare}
              onShare={() => setShareOpen(true)}
              onRequote={onRequote}
              requoteParams={prefillParams}
              prefillHref={prefillHref}
              quoteId={quote.id}
              exportData={exportData}
              hasToggleFavorite={!!onToggleFavorite}
              onToggleFavorite={handleToggleFavorite}
              favLoading={favLoading}
              isFav={isFav}
              localFavCount={localFavCount}
              hasReport={!!onReport}
              onOpenReport={() => {
                setReporting(true)
                setConfirming(null)
              }}
              localStatus={localStatus}
              currentUserId={currentUserId}
              createdBy={quote.created_by}
              hasInvalidate={!!onInvalidate}
              hasReactivate={!!onReactivate}
              hasDelete={!!onDelete}
              isAdminOrOwner={isAdminOrOwner}
              canDelete={canDelete}
              openConfirm={openConfirm}
            />
            {expanded && currentUserId && !live && (
              <QuoteComments
                quoteId={quote.id}
                currentUserId={currentUserId}
                currentUserRole={currentUserRole}
              />
            )}
          </div>
        </div>
      </div>

      {/* ── Share modal (tabs: Texto / Imagen) ── */}
      {!hideShare && (
        <ShareModal
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          quote={quote}
          exportData={exportData}
          exportTemplate={QuoteExportCard}
          shareTitle={shareTitle}
          titleText={titleText}
          advisor={advisor}
        />
      )}

      {/* ── Confirm modal ── */}
      <ConfirmActionModal
        confirming={confirming}
        onClose={() => setConfirming(null)}
        onConfirm={handleConfirm}
        saving={actionSaving}
      />

      {/* ── Report modal ── */}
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
