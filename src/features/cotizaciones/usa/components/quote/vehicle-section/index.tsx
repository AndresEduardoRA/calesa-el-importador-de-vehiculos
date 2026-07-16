'use client'

import { useRef, useState } from 'react'
import { useLive } from '@/features/live/components/live-provider'
import { isAuctionUrl } from '@/features/cotizaciones/usa/utils/url'
import { ClientAssignModal } from '@/features/cotizaciones/components/client-assign-modal'
import { InvoiceDataModal } from '../invoice-data-modal'
import type { VehicleSectionProps } from './types'
import { useScrapingRetryCountdown } from './use-scraping-retry-countdown'
import { ScrapingBanner } from './scraping-banner'
import { TitleToolbar } from './title-toolbar'
import { VehicleSearchInput } from './vehicle-search-input'
import { ScrapingFeedback } from './scraping-feedback'
import { LinkedVehicleCard } from './linked-vehicle-card'

export function VehicleSection({
  state,
  update,
  selectedLead,
  onLeadChange,
  // ---
  title,
  linkedVehicle,
  vehicleIncomplete,
  searchResults,
  isSearching,
  pendingAuctionUrl,
  scrapingDone,
  scrapingStatus,
  scrapingError,
  scrapingPartial,
  onTitleChange,
  onSelectVehicle,
  onStartScraping,
  onRetryAll,
  onRetryInfo,
  onRetryImages,
  onOpenManual,
  onUnlinkVehicle,
  onEditVehicle,
  onShowScrapedModal,
  onSaveTitleOnly,
  onShowPreview,
  onStartScrapingLot,
}: VehicleSectionProps) {
  const live = useLive()
  const [clientModalOpen, setClientModalOpen] = useState(false)
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const retryCountdown = useScrapingRetryCountdown(scrapingStatus)

  function handleWriteTitleOnly() {
    onTitleChange('') // clears pendingAuctionUrl, search results
    update({ lotOrUrl: '' })
    inputRef.current?.focus()
  }

  const trimmed = title.trim()
  const isUrl = isAuctionUrl(trimmed)

  const isFinal = state.kind === 'final'
  const invoiceComplete =
    isFinal &&
    Boolean(
      state.invoice_number &&
      state.invoice_date &&
      state.invoice_amount_usd &&
      state.invoice_url,
    )

  return (
    <>
      {/* ── Scraping banner ─────────────────────────────────────────────── */}
      {scrapingDone && <ScrapingBanner onShow={onShowScrapedModal} />}

      {/* ── Título ──────────────────────────────────────────────────────── */}
      <div>
        <TitleToolbar
          live={live}
          kind={state.kind}
          onToggleKind={() =>
            update({
              kind: state.kind === 'preliminary' ? 'final' : 'preliminary',
            })
          }
          selectedLead={selectedLead}
          onOpenClient={() => setClientModalOpen(true)}
          isFinal={isFinal}
          invoiceComplete={invoiceComplete}
          onOpenInvoice={() => setInvoiceModalOpen(true)}
          onShowPreview={onShowPreview}
          onOpenManual={onOpenManual}
        />

        <VehicleSearchInput
          title={title}
          onTitleChange={onTitleChange}
          inputRef={inputRef}
          linkedVehicle={linkedVehicle}
          searchResults={searchResults}
          isSearching={isSearching}
          onSelectVehicle={onSelectVehicle}
          onStartScrapingLot={onStartScrapingLot}
          onOpenManual={onOpenManual}
          onSaveTitleOnly={onSaveTitleOnly}
        />

        <ScrapingFeedback
          isUrl={isUrl}
          linkedVehicle={linkedVehicle}
          pendingAuctionUrl={pendingAuctionUrl}
          onStartScraping={onStartScraping}
          onOpenManual={onOpenManual}
          onWriteTitleOnly={handleWriteTitleOnly}
          scrapingStatus={scrapingStatus}
          scrapingError={scrapingError}
          retryCountdown={retryCountdown}
          onRetryAll={onRetryAll}
          onRetryInfo={onRetryInfo}
          onRetryImages={onRetryImages}
          scrapingPartial={scrapingPartial}
        />

        {linkedVehicle && (
          <LinkedVehicleCard
            linkedVehicle={linkedVehicle}
            vehicleIncomplete={vehicleIncomplete}
            onRetryImages={onRetryImages}
            scrapingStatus={scrapingStatus}
            onEditVehicle={onEditVehicle}
            onUnlinkVehicle={onUnlinkVehicle}
          />
        )}
      </div>

      {/* ── Modal: asignar cliente ────────────────────────────────────── */}
      <ClientAssignModal
        open={clientModalOpen}
        onClose={() => setClientModalOpen(false)}
        selectedLead={selectedLead}
        onLeadChange={onLeadChange}
      />

      {/* ── Modal: datos de invoice ──────────────────────────────────────── */}
      <InvoiceDataModal
        open={invoiceModalOpen}
        onClose={() => setInvoiceModalOpen(false)}
        invoiceNumber={state.invoice_number}
        invoiceDate={state.invoice_date}
        invoiceAmountUsd={state.invoice_amount_usd}
        invoiceUrl={state.invoice_url}
        update={update}
      />
    </>
  )
}
