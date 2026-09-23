/**
 * Tipos transversales de la feature vehículos. Espeja `cotizaciones/types.ts`:
 * un único lugar para las formas que cruzan páginas, componentes y queries.
 */
import type { VehicleFollowUp } from '@/types/database'

/** Resultado estándar de las server actions de vehículos (`{ ok?, error? }`). */
export interface ActionResult {
  ok?: boolean
  error?: string
}

/** Resumen de reservas por vehículo para las insignias de la tarjeta. */
export interface ResSummary {
  pending: number
  has_confirmed: boolean
}

/** Preview de una nota de seguimiento en el drawer de la lista de vehículos. */
export type VehicleFollowUpPreview = Pick<
  VehicleFollowUp,
  'id' | 'vehicle_id' | 'type' | 'summary' | 'happened_at'
>

/** Fila liviana de los selectores de vehículo, con la fase solo para display. */
export interface VehicleSearchItem {
  id: string
  lot: string
  name: string
  image_url: string | null
  current_state_name: string | null
  current_state_color: string | null
}

/** Página de resultados consumida por `VehicleCombobox`. */
export interface VehicleSearchPage {
  items: VehicleSearchItem[]
  hasMore: boolean
}
