/**
 * Tipos transversales de la feature vehículos. Espeja `cotizaciones/types.ts`:
 * un único lugar para las formas que cruzan páginas, componentes y queries.
 */

/** Resultado estándar de las server actions de vehículos (`{ ok?, error? }`). */
export type ActionResult = { ok?: boolean; error?: string }

/** Estado del workflow de vehículos tal como lo consume la lista y el FilterBar. */
export type VehicleState = {
  id: string
  name: string
  color: string
  is_initial: boolean
  allowed_roles: string[]
}

/** Resumen de reservas por vehículo para las insignias de la tarjeta. */
export type ResSummary = { pending: number; has_confirmed: boolean }

/** Preview de una nota de seguimiento en el drawer de la lista de vehículos. */
export type VehicleFollowUpPreview = {
  id: string
  vehicle_id: string
  type: string
  summary: string
  happened_at: string
}
