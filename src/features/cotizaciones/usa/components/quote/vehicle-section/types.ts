import type { LinkedVehicle } from '@/features/cotizaciones/usa/types'
import type {
  QuotePickerVehicle,
  SelectedLead,
} from '@/features/cotizaciones/types'
import type { ImportedPayload } from './copart-importer'

export type { SelectedLead }

/** Aviso "el vehículo ya tiene una cotización entregada" (se muestra en el modal). */
export interface DeliveredWarning {
  author: string
  createdAt: string
  onPreview: () => void
}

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
  /** Abre el modal de crear vehículo en modo alta manual. */
  onOpenCreate: () => void
  /** Datos importados de Copart listos para confirmar (abre el form). */
  onImported: (payload: ImportedPayload) => void
  onUnlinkVehicle: () => void
  onEditVehicle: () => void
  /** Abre el detalle del vehículo (drawer en desktop / maestro-detalle mobile). */
  onOpenDetail: (vehicle: QuotePickerVehicle) => void
  /** Aviso "ya tiene cotización entregada" (se muestra dentro del modal). */
  deliveredWarning?: DeliveredWarning | null | undefined
}
