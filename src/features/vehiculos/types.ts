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
