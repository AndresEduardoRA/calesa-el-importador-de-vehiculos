import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { getRoleContext } from '@/features/auth/lib/roles'
import type { FlowRoleGrants } from '@/features/configuracion/lib/flow-role-rules'

/** De qué flujo «por fase» se leen las concesiones de rol. */
export type PhaseGrantSource = 'parts' | 'china'

/** La clave que da derecho a mover una entidad de fase en cada flujo. */
const ADVANCE_KEY: Record<PhaseGrantSource, string | null> = {
  parts: 'parts.item.advance',
  // `china.unit.advance` la crea C2. Hasta entonces la clave no existe, nadie la tiene, y
  // avisar «nadie puede mover hasta acá» en cada fase restringida sería decir algo que no
  // es una decisión de quien configura: sin `advanceHolders` el aviso no se inventa
  // (`nobodyCanMoveTo`).
  china: null,
}

/**
 * Los roles que se pueden conceder en una fase de los flujos «por fase» —Repuestos
 * (§4.3) y China (§6.3)— y quién los tiene. A diferencia de `getFlowRoleGrants`
 * (vehículos):
 *
 *  · **Se ofrecen todos los roles, también los de sistema**: no hay enum que los
 *    cubra, y «dueño» o «asesor» son roles como cualquier otro para esta regla.
 *  · Hay una sola tabla por flujo (`part_state_allowed_roles`,
 *    `china_unit_state_allowed_roles`), sin concesiones por transición.
 *  · Trae `advanceHolders`: por cada persona activa que tiene la clave de mover
 *    del flujo (`parts.item.advance`; `china.unit.advance`, que nace en C2 y hasta entonces
 *    nadie tiene), los ids de todos sus roles — para avisar «nadie
 *    puede mover hasta acá» cuando una fase queda restringida a roles que
 *    ninguna de ellas tiene. Sale de las mismas tablas que `my_permissions()`
 *    (`user_roles ⋈ role_permissions`), todas de lectura abierta a
 *    `authenticated`; las personas bloqueadas no cuentan (no pueden mover nada).
 *
 * **Dominancia**: igual que en vehículos, sale de `my_role_context()` (la
 * calculada en SQL con los permisos reales, la que exigen las RPC al dar o
 * quitar un rol). La pantalla sólo la usa para deshabilitar con el motivo.
 */
export async function getPhaseFlowRoleGrants(
  source: PhaseGrantSource,
): Promise<FlowRoleGrants> {
  const supabase = await createClient()

  const [
    { data: roles },
    { data: rolePermissions },
    { data: permissions },
    { data: grantRows },
    { data: userRoles },
    { data: profiles },
    context,
    mine,
  ] = await Promise.all([
    supabase
      .from('roles')
      .select('id, key, name, is_system, sort_order')
      .order('is_system', { ascending: false })
      .order('sort_order', { ascending: false })
      .order('name'),
    supabase.from('role_permissions').select('role_id, permission_key'),
    supabase.from('permissions').select('key, name'),
    source === 'china'
      ? supabase
          .from('china_unit_state_allowed_roles')
          .select('state_id, role_id')
      : supabase.from('part_state_allowed_roles').select('state_id, role_id'),
    supabase.from('user_roles').select('user_id, role_id'),
    supabase.from('profiles').select('id, is_blocked'),
    getRoleContext(),
    getEffectivePermissions(),
  ])

  const mineSet: ReadonlySet<string> = mine
  const permissionName = new Map(
    (permissions ?? []).map((p) => [p.key, p.name]),
  )
  const dominatedByKey = new Map(context.map((r) => [r.key, r.isSelectable]))

  const keysByRole = new Map<string, string[]>()
  for (const rp of rolePermissions ?? []) {
    keysByRole.set(rp.role_id, [
      ...(keysByRole.get(rp.role_id) ?? []),
      rp.permission_key,
    ])
  }

  const options = (roles ?? []).map((r) => {
    const isDominated = dominatedByKey.get(r.key) ?? false
    return {
      id: r.id,
      key: r.key,
      name: r.name,
      isSystem: r.is_system,
      isDominated,
      missingPermissions: isDominated
        ? []
        : (keysByRole.get(r.id) ?? [])
            .filter((k) => !mineSet.has(k))
            .map((k) => permissionName.get(k) ?? k)
            .sort((a, b) => a.localeCompare(b, 'es')),
    }
  })

  const advanceKey = ADVANCE_KEY[source]
  const rolesWithKey = new Set(
    (rolePermissions ?? [])
      .filter((rp) => rp.permission_key === advanceKey)
      .map((rp) => rp.role_id),
  )
  const blocked = new Set(
    (profiles ?? []).filter((p) => p.is_blocked).map((p) => p.id),
  )
  const rolesByUser = new Map<string, string[]>()
  for (const ur of userRoles ?? []) {
    if (!blocked.has(ur.user_id)) {
      rolesByUser.set(ur.user_id, [
        ...(rolesByUser.get(ur.user_id) ?? []),
        ur.role_id,
      ])
    }
  }
  const advanceHolders = [...rolesByUser.values()].filter((ids) =>
    ids.some((id) => rolesWithKey.has(id)),
  )

  const byState: Record<string, string[]> = {}
  for (const row of grantRows ?? []) {
    byState[row.state_id] = [...(byState[row.state_id] ?? []), row.role_id]
  }

  return {
    roles: options,
    byState,
    byTransition: {},
    // Sin clave de mover todavía (China hasta C2) no se puede afirmar quién no puede mover.
    ...(advanceKey != null ? { advanceHolders } : {}),
  }
}
