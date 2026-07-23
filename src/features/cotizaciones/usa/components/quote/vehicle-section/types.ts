import type {
  LinkedVehicle,
  WizardUpdate,
} from '@/features/cotizaciones/usa/types'
import type { SelectedLead } from '@/features/cotizaciones/types'
import type { ScrapingStatus } from '@/features/cotizaciones/stores/scraping-store'

export type { SelectedLead }

export type SearchResult = Pick<
  LinkedVehicle,
  'id' | 'lot' | 'name' | 'image_url'
> & {
  vehicleIncomplete?: boolean | undefined
}

export interface VehicleSectionProps {
  update: WizardUpdate
  // ---
  title: string
  linkedVehicle: LinkedVehicle | null
  vehicleIncomplete?: boolean | undefined
  searchResults: SearchResult[]
  isSearching: boolean
  pendingAuctionUrl: string | null
  scrapingDone: boolean
  scrapingStatus: ScrapingStatus
  scrapingError?: string | null | undefined
  scrapingPartial?: boolean | undefined
  onTitleChange: (value: string) => void
  onSelectVehicle: (vehicle: SearchResult) => void
  onStartScraping: () => void
  onRetryAll?: (() => void) | undefined
  onRetryInfo?: (() => void) | undefined
  onRetryImages?: (() => void) | undefined
  onOpenManual: () => void
  onUnlinkVehicle: () => void
  onEditVehicle: () => void
  onShowScrapedModal: () => void
  onSaveTitleOnly: () => void
  onStartScrapingLot?: ((url: string) => void) | undefined
}
