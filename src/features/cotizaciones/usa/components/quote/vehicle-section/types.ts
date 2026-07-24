import type { LinkedVehicle } from '@/features/cotizaciones/usa/types'
import type {
  QuotePickerVehicle,
  SelectedLead,
} from '@/features/cotizaciones/types'

export type { SelectedLead }

export type SearchResult = Pick<
  LinkedVehicle,
  'id' | 'lot' | 'name' | 'image_url'
> & {
  vehicleIncomplete?: boolean | undefined
}

export interface VehicleSectionProps {
  title: string
  linkedVehicle: LinkedVehicle | null
  vehicleIncomplete?: boolean | undefined
  onTitleChange: (value: string) => void
  /** Vincula un vehículo ya en BD (elegido en la lista). */
  onSelectVehicle: (vehicle: SearchResult) => void
  /** Abre el modal de crear vehículo (donde vive el scraping desde la Fase 4). */
  onOpenCreate: () => void
  onUnlinkVehicle: () => void
  onEditVehicle: () => void
  /** Abre el detalle del vehículo (drawer en desktop / maestro-detalle mobile). */
  onOpenDetail: (vehicle: QuotePickerVehicle) => void
}
