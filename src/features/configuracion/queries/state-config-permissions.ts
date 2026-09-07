import 'server-only'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'

/**
 * Permisos de la pantalla `/configuracion/flujos`.
 *
 * `canConfigStates` es la clave `logistics.state_config.write`, que hoy sólo
 * tiene `owner`. Reemplaza al `requireRole('owner')` que gateaba la ruta antes
 * (Decisión 3): aquel comparaba el rol a mano —lo que la regla del proyecto
 * prohíbe desde la Fase 3 del RBAC— y además **rebotaba al admin al panel sin
 * ninguna explicación**, porque `requireRole` hace `redirect`, no `notFound`.
 * Ahora el admin entra y ve la pantalla en solo lectura: la configuración de
 * fases explica por qué un vehículo está trabado, que es información de
 * diagnóstico que necesita.
 *
 * Se lee con `getEffectivePermissions()` y no con `getLogisticsPermissions()`
 * para no crear una dependencia de `configuracion` hacia `logistica`; es
 * además lo que ya hace `/configuracion/roles`, la otra ruta de esta feature
 * gateada por permiso.
 */
export async function getStateConfigPermissions(): Promise<{
  canConfigStates: boolean
  canWriteCatalog: boolean
}> {
  const can = await getEffectivePermissions()
  return {
    canConfigStates: can.has('logistics.state_config.write'),
    canWriteCatalog: can.has('logistics.catalog.write'),
  }
}

/**
 * Gate de las server actions de esta pantalla. Devuelve el mensaje de error, o
 * `null` si puede escribir.
 *
 * **Es el candado de afuera, no el único.** El de adentro son las RPC
 * `SECURITY DEFINER`, que reafirman el permiso y se aplican igual si alguien
 * llama la función directo por PostgREST, saltándose esta UI. Éste existe para
 * que una server action invocada a mano falle rápido y en castellano en vez de
 * hacer el viaje a la base para volver con un 42501. Mismo doble candado que
 * documenta `settings-actions.ts`.
 *
 * No usa `requireRole`: eso redirige, y un `NEXT_REDIRECT` deja al llamador
 * sin el `{ error }` que la pantalla espera para mostrar el aviso.
 */
export async function denyUnlessCanConfigStates(): Promise<string | null> {
  const { canConfigStates } = await getStateConfigPermissions()
  return canConfigStates
    ? null
    : 'No tenés permiso para configurar el flujo de estados.'
}
