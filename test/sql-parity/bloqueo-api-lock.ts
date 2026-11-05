/**
 * El candado que `20261105140000_bloqueo_api.sql` pone en cada tabla: una política RESTRICTIVE `"<tabla>: no bloqueado"`
 * (o `"<tabla>: no bloqueado (leer|insertar|editar|borrar)"`) que pide `NOT caller_is_blocked()`. Los tests que fijan el
 * conjunto EXACTO de políticas de una tabla (`tablePolicies`) lo filtran con `isBlockLock`: el candado no es una regla de
 * negocio de esa tabla, es la de toda la API, y la red de `bloqueo-api.sql-parity.test.ts` es la que lo vigila.
 */
export interface LockCandidate {
  name: string
  permissive: string
}

/** El nombre exacto de un candado de tabla. */
export const BLOCK_LOCK_NAME =
  /: no bloqueado(?: \((?:leer|insertar|editar|borrar)\))?$/

/** ¿Es un candado del bloqueo? Nombre exacto Y RESTRICTIVE: una permisiva con ese nombre no cuenta. */
export function isBlockLock(policy: LockCandidate): boolean {
  return (
    policy.permissive === 'RESTRICTIVE' && BLOCK_LOCK_NAME.test(policy.name)
  )
}

/** Las políticas de una tabla sin su candado. */
export function withoutBlockLock<T extends LockCandidate>(policies: T[]): T[] {
  return policies.filter((p) => !isBlockLock(p))
}
