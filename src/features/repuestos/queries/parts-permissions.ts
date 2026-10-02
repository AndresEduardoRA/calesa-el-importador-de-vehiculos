import 'server-only'

import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { getPerspective } from '@/lib/layout/perspective'
import type { PartsPermissions } from '../types'

/**
 * Permisos de la sección Repuestos, de la puerta única del frontend
 * (`getEffectivePermissions()`, ya intersectada con la perspectiva).
 *
 * **Entrar a la sección no pasa por acá**: el layout `(repuestos)` pregunta
 * `has('parts.project.read')` directo y hace `notFound()`. Esto es lo que
 * deciden los botones de adentro.
 *
 * `canConfigureFlow` es el puente hasta B2. `/configuracion/flujos` todavía
 * deja entrar sólo a admin/owner por rol (su `page.tsx`), así que ofrecer el
 * enlace a quien tiene la clave pero no el rol llevaría a un 404. B2 cambia
 * ese gate a `flows.parts.write` y esta línea a la misma clave.
 */
export async function getPartsPermissions(): Promise<PartsPermissions> {
  const [can, { role }] = await Promise.all([
    getEffectivePermissions(),
    getPerspective(),
  ])
  return {
    canWriteCatalog: can.has('parts.catalog.write'),
    canConfigureFlow:
      (role === 'admin' || role === 'owner') &&
      can.has('logistics.state_config.write'),
  }
}

/** Candado de afuera de las server actions de catálogos: falla rápido y en
 *  castellano. El de adentro son las RPC (`parts.catalog.write` otra vez). */
export async function denyUnlessCanWritePartsCatalog(): Promise<string | null> {
  const can = await getEffectivePermissions()
  return can.has('parts.catalog.write')
    ? null
    : 'No tenés permiso para editar los catálogos de repuestos.'
}
