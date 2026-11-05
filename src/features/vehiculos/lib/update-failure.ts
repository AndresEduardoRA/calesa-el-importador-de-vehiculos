import type {
  VehicleUpdateBlock,
  VehicleUpdateFailure,
} from '@/features/vehiculos/types'

/**
 * Quién intenta actualizar, lo justo para decidir si la base lo va a dejar.
 * Espeja la policy `"vehicles: editar"`: perfil no bloqueado **y** (creador del
 * vehículo, o rol admin/owner). No hay clave de permiso para esto.
 */
export interface UpdateActor {
  id: string
  role: string
  isBlocked: boolean
}

/** Los roles que editan el vehículo de cualquiera (`"vehicles: editar"`). */
const EDITS_ANY_VEHICLE = ['admin', 'owner']

/**
 * Si la base va a rechazar la actualización de un vehículo, y por qué.
 * `undefined` = se puede. El bloqueo manda sobre el rol: la policy lo exige a
 * todos, también al dueño.
 */
export function updateBlockFor(
  actor: UpdateActor,
  createdBy: string | null,
): VehicleUpdateBlock | undefined {
  if (actor.isBlocked) {
    return 'blocked'
  }
  if (EDITS_ANY_VEHICLE.includes(actor.role)) {
    return undefined
  }
  return createdBy === actor.id ? undefined : 'not_owner'
}

/**
 * Qué pasó cuando un UPDATE afectó 0 filas sin error. `visibleRow` es el
 * vehículo releído con la sesión de quien guarda: la RESTRICTIVE de la
 * papelera lo esconde a todos, así que `null` = papelera (o purgado)...
 * salvo para un bloqueado: desde `20261105140000_bloqueo_api.sql` la base le
 * cierra también la lectura, así que a él la fila no se le ve nunca y el
 * motivo es el bloqueo, no la papelera. Por eso el bloqueo se mira primero
 * (da lo mismo antes y después de esa migración).
 */
export function diagnoseZeroRows(
  actor: UpdateActor | null,
  visibleRow: { created_by: string | null } | null,
): Extract<
  VehicleUpdateFailure,
  'trashed' | 'not_owner' | 'blocked' | 'unknown'
> {
  if (actor?.isBlocked) {
    return 'blocked'
  }
  if (!visibleRow) {
    return 'trashed'
  }
  if (!actor) {
    return 'unknown'
  }
  return updateBlockFor(actor, visibleRow.created_by) ?? 'unknown'
}

/**
 * Clasifica un error de Postgres de un UPDATE de `vehicles`.
 *
 * - `23505`: el índice único `(platform, lot)`.
 * - `23514` que **no** es un CHECK de tabla: el trigger H2
 *   (`_vehicle_phase_keep_check`), que levanta con `raise exception '%'` +
 *   errcode y por eso su mensaje nunca trae «violates check constraint». H2 no
 *   tiene un SQLSTATE propio (a diferencia de PT409), así que es lo único que
 *   lo separa de `vehicles_mileage_chk` y compañía; el mensaje ya nombra la fase
 *   y el requisito y se muestra tal cual.
 */
export function classifyUpdateError(error: {
  code?: string | null | undefined
  message: string
}): Extract<VehicleUpdateFailure, 'duplicate_lot' | 'phase_keep'> | null {
  if (error.code === '23505') {
    return 'duplicate_lot'
  }
  if (
    error.code === '23514' &&
    !/violates check constraint/i.test(error.message)
  ) {
    return 'phase_keep'
  }
  return null
}

/** El texto de cada motivo que la action decide por su cuenta (no el de la base). */
export const UPDATE_FAILURE_MESSAGES: Record<
  Extract<
    VehicleUpdateFailure,
    'trashed' | 'not_owner' | 'blocked' | 'unknown'
  >,
  string
> = {
  trashed:
    'Este vehículo está en la papelera (o ya se purgó): no se puede actualizar. Un admin puede restaurarlo desde Vehículos → Papelera.',
  not_owner:
    'Este vehículo lo cargó otro asesor: sólo quien lo creó, un admin o el dueño pueden actualizarlo. Podés seleccionarlo para cotizar.',
  blocked:
    'Tu cuenta está bloqueada: no podés modificar vehículos. Hablá con un admin.',
  unknown:
    'La base no aceptó el cambio y no se pudo determinar el motivo. Recargá e intentá de nuevo.',
}

/** Lo que el panel del cotizador dice en vez de ofrecer «Actualizar». */
export const UPDATE_BLOCK_NOTES: Record<VehicleUpdateBlock, string> = {
  not_owner: 'Lo cargó otro asesor: podés seleccionarlo, no actualizarlo.',
  blocked: 'Tu cuenta está bloqueada: no podés actualizar vehículos.',
}
