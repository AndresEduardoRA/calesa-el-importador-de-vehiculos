import 'server-only'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'

/**
 * Permisos de la pantalla `/configuracion/flujos`.
 *
 * `canConfigStates` es la clave `logistics.state_config.write`, que desde
 * `20260912110000_admin_vehicle_state_config_write.sql` tienen `owner` y
 * `admin` (antes, sólo `owner`). Reemplaza al `requireRole('owner')` que
 * gateaba la ruta antes: aquel comparaba el rol a mano —lo que la regla del
 * proyecto prohíbe desde la Fase 3 del RBAC— y además **rebotaba al admin al
 * panel sin ninguna explicación**, porque `requireRole` hace `redirect`, no
 * `notFound`.
 *
 * El admin administra el flujo completo, igual que el dueño (crear,
 * renombrar y reordenar fases, jubilarlas, agregar y quitar transiciones, y
 * las casillas de visibilidad del portal) — no es una pantalla de solo
 * lectura para admin: la RLS de `vehicle_states`/`vehicle_state_transitions`
 * y las 4 RPC de `20260907140001_config_vehicle_state_rpcs.sql` se gatean
 * con esta misma clave, no con el rol base (ver
 * `20260912110000_admin_vehicle_state_config_write.sql`).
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

/**
 * El mismo candado de afuera que `denyUnlessCanConfigStates`, pero para la
 * clave que de verdad gatea `document_types`: `logistics.catalog.write`, no
 * `logistics.state_config.write`. Hoy las dos las tienen owner y admin, pero
 * son permisos distintos que llegaron a ese mismo resultado por caminos
 * separados (ver el comentario de arriba) — usar la de estados acá sería
 * casualidad, no la clave que realmente protege el catálogo. La usan
 * `create_document_type`, `set_document_type_active` y
 * `swap_document_type_sort_order` (`20260915110000_document_type_catalog_rpcs.sql`),
 * la misma que ya exige `rename_document_type`.
 */
export async function denyUnlessCanWriteCatalog(): Promise<string | null> {
  const { canWriteCatalog } = await getStateConfigPermissions()
  return canWriteCatalog
    ? null
    : 'No tenés permiso para editar el catálogo de documentos.'
}

/**
 * El candado de afuera de las actions del flujo de REPUESTOS: la clave
 * `flows.parts.write`, que es la que exigen las once RPC `*_part_state*` y las
 * políticas de `part_states` y compañía (B2a). Misma razón y misma forma que
 * `denyUnlessCanConfigStates`; no reutiliza `logistics.state_config.write`
 * porque son claves distintas y un rol aditivo puede tener una sola.
 */
export async function denyUnlessCanConfigPartStates(): Promise<string | null> {
  const can = await getEffectivePermissions()
  return can.has('flows.parts.write')
    ? null
    : 'No tenés permiso para configurar el flujo de repuestos.'
}

/**
 * El candado de afuera de las actions del flujo **China** (C1): la clave
 * `flows.china.write`, que es la que exigen las RPC `*_china_unit_state*` y las políticas
 * de `china_unit_states` y compañía. Misma razón y misma forma que
 * `denyUnlessCanConfigPartStates`: son claves distintas y un rol aditivo puede tener una
 * sola.
 */
export async function denyUnlessCanConfigChinaStates(): Promise<string | null> {
  const can = await getEffectivePermissions()
  return can.has('flows.china.write')
    ? null
    : 'No tenés permiso para configurar el flujo China.'
}
