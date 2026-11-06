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

/**
 * La expresión EXACTA de cada candado, como la deparsea Postgres en `pg_policies` (espacios normalizados). Una subcadena no
 * alcanza: `(<la forma buena>) OR true` la contiene y deja pasar a todos. Dos candados son distintos a propósito: el de leer de
 * `profiles` (la fila propia, sin sublink para no recursar con el WITH CHECK de «editar propio») y el de leer de
 * `storage.objects` (deja pasar los tres buckets del catálogo de venta).
 */
export const LOCK_EXPRESSION =
  '((( SELECT caller_is_blocked() AS caller_is_blocked))::integer <> 1)'

export const LOCK_EXPRESSION_EXCEPTIONS: Record<string, string> = {
  'public.profiles.profiles: no bloqueado (leer)':
    '((id = auth.uid()) OR (NOT caller_is_blocked()))',
  'storage.objects.no_bloqueado_leer': `((bucket_id = ANY (ARRAY['catalog'::text, 'catalog-files'::text, 'office'::text])) OR ${LOCK_EXPRESSION})`,
}

export interface LockPolicyText {
  cmd: string
  using: string | null
  withCheck: string | null
}

const squash = (text: string | null): string | null =>
  text === null ? null : text.replace(/\s+/g, ' ').trim()

/**
 * Qué está mal en la expresión de un candado, o `null` si es exactamente la esperada: el INSERT lleva sólo `WITH CHECK`; el
 * resto, sólo `USING` (que hace de `WITH CHECK` en UPDATE y ALL).
 */
export function lockExpressionProblem(
  key: string,
  policy: LockPolicyText,
): string | null {
  const expected = LOCK_EXPRESSION_EXCEPTIONS[key] ?? LOCK_EXPRESSION
  const using = squash(policy.using)
  const check = squash(policy.withCheck)
  if (policy.cmd === 'INSERT') {
    if (using !== null) {
      return `INSERT no debería llevar USING: ${using}`
    }
    return check === expected
      ? null
      : `WITH CHECK distinto de lo esperado.\n  tiene:    ${String(check)}\n  esperaba: ${expected}`
  }
  if (check !== null) {
    return `${policy.cmd} no debería llevar WITH CHECK: ${check}`
  }
  return using === expected
    ? null
    : `USING distinto de lo esperado.\n  tiene:    ${String(using)}\n  esperaba: ${expected}`
}
