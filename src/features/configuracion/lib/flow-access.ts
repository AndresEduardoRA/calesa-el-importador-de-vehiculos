import type { PermissionKey } from '@/types/database'
import type { FlowKind } from './flow-model'

/**
 * Las pestañas de `/configuracion/flujos`, en el orden en que se ofrecen
 * (docs/flujos-por-origen.md §1.3: USA · China · Repuestos). **China todavía no
 * tiene pestaña**: no tiene fases hasta C1, y una pestaña vacía sólo confunde.
 * Entra a esta lista (y a `FLOW_WRITE_KEY`, con `flows.china.write`) en ese paso.
 */
export const FLOW_TABS = ['usa', 'parts'] as const satisfies readonly FlowKind[]

/**
 * Quién ve y quién edita cada pestaña de `/configuracion/flujos`
 * (docs/repuestos-y-flujos.md §5.3). Puro: la página le pasa el rol efectivo y
 * un `has()` de la puerta única de permisos (`getEffectivePermissions()`, ya
 * intersectada con la perspectiva).
 *
 *  · **Edita** quien tiene la clave de esa pestaña: `logistics.state_config.write`
 *    para USA, `flows.parts.write` para repuestos. Cada pestaña con la suya.
 *  · **Ve** quien la edita, y además dueño y admin aunque no la tengan: la
 *    configuración del flujo es lo que explica por qué un vehículo (o un
 *    repuesto) está trabado, y eso lo necesitan para operar (la razón por la que
 *    el gate dejó de rebotar al admin, A1). Ven sin escribir.
 *  · **Entra a la página** quien ve alguna de las dos. Quien no ve ninguna recibe
 *    `notFound()`.
 */
export const FLOW_WRITE_KEY: Partial<Record<FlowKind, PermissionKey>> = {
  usa: 'logistics.state_config.write',
  parts: 'flows.parts.write',
}

export interface FlowTabAccess {
  kind: FlowKind
  canView: boolean
  canWrite: boolean
}

export function flowTabAccess({
  role,
  has,
}: {
  role: string
  has: (key: PermissionKey) => boolean
}): FlowTabAccess[] {
  const isAdminOrOwner = role === 'admin' || role === 'owner'
  return FLOW_TABS.map((kind) => {
    const key = FLOW_WRITE_KEY[kind]
    const canWrite = key != null && has(key)
    return { kind, canWrite, canView: canWrite || isAdminOrOwner }
  })
}

/**
 * La pestaña que se muestra. `requested` (`?flujo=`) gana si la persona puede
 * verla; si no —o si es otra cosa, o falta— cae a la primera que sí puede ver
 * (USA antes que repuestos, el orden en que se ofrecen). `null` sólo si no
 * ve ninguna: nunca devuelve una pestaña que no podría ver, y por eso un
 * `?flujo=repuestos` ajeno no da 404 ni una pantalla vacía.
 */
export function resolveFlowTab(
  requested: FlowKind | null,
  access: readonly FlowTabAccess[],
): FlowKind | null {
  const visible = access.filter((a) => a.canView)
  if (requested != null && visible.some((a) => a.kind === requested)) {
    return requested
  }
  return visible[0]?.kind ?? null
}
