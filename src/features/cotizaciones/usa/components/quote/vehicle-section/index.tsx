'use client'

import { useRef } from 'react'
import { PenLine } from 'lucide-react'
import { isAuctionUrl } from '@/features/cotizaciones/usa/utils/url'
import type { VehicleSectionProps } from './types'
import { useScrapingRetryCountdown } from './use-scraping-retry-countdown'
import { ScrapingBanner } from './scraping-banner'
import { VehicleSearchInput } from './vehicle-search-input'
import { ScrapingFeedback } from './scraping-feedback'
import { LinkedVehicleCard } from './linked-vehicle-card'

/**
 * Contenido del tab **Vehículo** (USA): búsqueda/scraping del vehículo de
 * subasta, tarjeta del vehículo vinculado y creación manual. El cliente y el
 * invoice viven en sus propios tabs; la vista previa se dispara desde el centro.
 */
export function VehicleSection({
  update,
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
  onStartScrapingLot,
}: VehicleSectionProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const retryCountdown = useScrapingRetryCountdown(scrapingStatus)

  function handleWriteTitleOnly() {
    onTitleChange('') // clears pendingAuctionUrl, search results
    update({ lotOrUrl: '' })
    inputRef.current?.focus()
  }

  const trimmed = title.trim()
  const isUrl = isAuctionUrl(trimmed)

  return (
    <div className="space-y-3">
      {/* ── Scraping banner ───────────────────────────────────────────────── */}
      {scrapingDone && <ScrapingBanner onShow={onShowScrapedModal} />}

      {/* ── Crear vehículo manualmente ────────────────────────────────────── */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={onOpenManual}
          className="flex items-center gap-1.5 rounded-full border border-(--color-line) bg-(--color-surface-2) px-3 py-1.5 text-sm font-medium transition-colors hover:bg-(--color-surface)"
          title="Crear vehículo manualmente"
        >
          <PenLine size={14} />
          <span>Crear vehículo manualmente</span>
        </button>
      </div>

      {/* ── Título / búsqueda ─────────────────────────────────────────────── */}
      <div>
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
    </div>
  )
}
