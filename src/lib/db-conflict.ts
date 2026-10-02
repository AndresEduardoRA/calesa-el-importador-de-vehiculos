/**
 * El conflicto de edición concurrente que levanta la base, en UN solo lugar.
 *
 * Una RPC con bloqueo optimista (`p_expected_updated_at`, `p_expected_state_id`)
 * que encuentra el valor esperado distinto del actual aborta con SQLSTATE
 * **PT409** (`20261002220000_conflict_sqlstate_pt409.sql`). No es 40001 a
 * propósito: PostgREST reintenta toda transacción que termina en 40001, y un
 * valor esperado viejo no se resuelve reintentando — la petición quedaba
 * colgada 60 s sin que el mensaje llegara. PT409 sale como HTTP 409, de
 * inmediato y con el mensaje intacto («… cambió en otra pestaña o por otra
 * persona … Recargá …»).
 *
 * Quien llama a una de esas RPC reconoce el conflicto con `isConflictError` y
 * lo marca en su resultado con `conflictFlag`, para que la pantalla ofrezca
 * «Recargar» sin tener que leer la redacción del mensaje.
 */

/** SQLSTATE de «alguien cambió esto mientras lo editabas». */
export const CONFLICT_SQLSTATE = 'PT409'

/** Lo único que se mira de un error de PostgREST/Postgres. */
interface MaybeDbError {
  code?: string | null
}

export function isConflictError(
  error: MaybeDbError | null | undefined,
): boolean {
  return error?.code === CONFLICT_SQLSTATE
}

/**
 * `{ conflict: true }` si el error es el conflicto, `{}` si no. Se esparce en
 * el resultado de una action (`{ error: error.message, ...conflictFlag(error) }`)
 * porque `exactOptionalPropertyTypes` no deja poner `conflict: undefined`.
 */
export function conflictFlag(
  error: MaybeDbError | null | undefined,
): { conflict: true } | Record<string, never> {
  return isConflictError(error) ? { conflict: true } : {}
}
