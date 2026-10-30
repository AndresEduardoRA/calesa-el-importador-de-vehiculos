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

/**
 * Por qué una actualización de un vehículo no se guardó. Antes todo UPDATE que
 * afectaba 0 filas decía «fue eliminado del inventario»: la papelera, la policy
 * `"vehicles: editar"` (sólo el creador, admin u owner) y el perfil bloqueado
 * dan el mismo 0 filas sin error, así que la persona no podía saber cuál era.
 */
export type VehicleUpdateFailure =
  /** Está en la papelera (o ya se purgó): la RESTRICTIVE lo esconde hasta al owner. */
  | 'trashed'
  /** Lo cargó otro asesor: sólo el creador, un admin o el dueño lo actualizan. */
  | 'not_owner'
  /** El perfil de quien guarda está bloqueado (`profiles.is_blocked`). */
  | 'blocked'
  /** El trigger H2: la fase actual pide un dato o documento que esto vaciaría. */
  | 'phase_keep'
  /** Otro vehículo vivo ya tiene ese (plataforma, lote). */
  | 'duplicate_lot'
  /** 0 filas y ninguna de las causas conocidas: no se inventa un motivo. */
  | 'unknown'

/** Las dos razones por las que se sabe de antemano que no se puede actualizar. */
export type VehicleUpdateBlock = Extract<
  VehicleUpdateFailure,
  'not_owner' | 'blocked'
>

/**
 * Si quien consulta puede actualizar un vehículo, y si no, por qué. Es el mismo
 * criterio que decide «Actualizar» en el panel del cotizador y el que explica
 * un rechazo al guardar; lo usa también el lápiz de editar del vinculado.
 */
export type VehicleUpdateAccess = 'allowed' | 'trashed' | VehicleUpdateBlock

/** Resultado de las actions que actualizan un vehículo. */
export interface UpdateVehicleResult {
  error?: string
  reason?: VehicleUpdateFailure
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
