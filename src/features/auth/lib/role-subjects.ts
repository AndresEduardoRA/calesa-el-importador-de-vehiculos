import 'server-only'

import { cache } from 'react'
import { getRoleContext } from '@/features/auth/lib/roles'
import {
  getEffectivePermissions,
  getRealPermissions,
} from '@/features/auth/lib/permissions'
import { getPerspective } from '@/lib/layout/perspective'

const TRANSITION_ANY = 'logistics.state.transition.any'

/**
 * Un sujeto para las reglas que la base resuelve por ROL y no por clave de
 * permiso — hoy, sólo el gate de `change_vehicle_state()`.
 */
export interface RoleSubject {
  /** El rol de sistema (`profiles.role`): el que mira el enum `allowed_roles`
   *  y la exención de owner/admin. */
  baseRole: string
  /** `roles.key` de todos los roles que cuentan, el base incluido: los que
   *  pueden coincidir con una concesión de las tablas puente. */
  roleKeys: readonly string[]
  /**
   * Tiene la clave `logistics.state.transition.any` (R2, docs/flujos-por-origen.md
   * §6.2): `change_vehicle_state()` no le aplica la lista de la fase ni la de la
   * transición. Ausente = no la tiene.
   */
  canTransitionAny?: boolean
}

export interface RoleSubjects {
  /** Quién es de verdad: rol base real + todos sus roles asignados. Es lo
   *  único que mira el servidor. */
  real: RoleSubject
  /**
   * La perspectiva simulada, como una persona que sólo tuviera ese rol; `null`
   * sin simular. Quien la consuma la INTERSECTA con `real`: la perspectiva
   * sólo puede restringir lo que ve la UI, nunca ampliarlo (el mismo
   * invariante que `my_effective_permissions()`, docs/rbac/00-diseno-rbac.md
   * §6.3).
   */
  perspective: RoleSubject | null
}

/**
 * «Qué roles tengo», de la misma fuente que `getEffectivePermissions()`:
 * `getPerspective()` (la cookie clampeada por dominancia, y la distinción
 * simular / no simular) + `my_role_context()` (`isAssigned`). A7 de
 * docs/repuestos-y-flujos.md §4.2: el espejo de `change_vehicle_state()`
 * (`vehiculos/lib/state-targets.ts`) necesita los roles aditivos de la
 * persona, no sólo la clave de la perspectiva.
 *
 * ⚠ Como la perspectiva, esto NO es un límite de seguridad: el servidor usa
 * siempre los roles reales de `auth.uid()` y no se entera de la perspectiva.
 *
 * Vive en su propio archivo y no en `roles.ts` porque `perspective.ts` ya
 * importa `roles.ts`: ponerlo ahí cerraría un ciclo.
 *
 * `React.cache()`: las dos fuentes ya son una llamada por request.
 */
export const getRoleSubjects = cache(async (): Promise<RoleSubjects> => {
  const [perspective, roles, realPermissions, effectivePermissions] =
    await Promise.all([
      getPerspective(),
      getRoleContext(),
      getRealPermissions(),
      getEffectivePermissions(),
    ])

  return {
    real: {
      baseRole: perspective.realRole,
      roleKeys: roles.filter((r) => r.isAssigned).map((r) => r.key),
      canTransitionAny: realPermissions.has(TRANSITION_ANY),
    },
    // Los permisos efectivos son real ∩ perspectiva: quien los consume exige
    // además que pase `real`, así que acá basta la intersección.
    perspective: perspective.simulating
      ? {
          baseRole: perspective.role,
          roleKeys: [perspective.role],
          canTransitionAny: effectivePermissions.has(TRANSITION_ANY),
        }
      : null,
  }
})
