import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { readWithRetry } from '@/lib/supabase/read-retry'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { getRoleContext } from '@/features/auth/lib/roles'
import type {
  FlowRoleGrants,
  FlowRoleOption,
} from '@/features/configuracion/lib/flow-role-rules'
import type { UserRole } from '@/types/database'

/**
 * Los roles adicionales concedidos en el flujo de vehículos (las dos tablas
 * puente de A7, docs/repuestos-y-flujos.md §4.2) y los roles que el inspector
 * puede ofrecer, con su dominancia respecto de quien mira.
 *
 * Se leen enteros, como el resto de `getFlujosData`: son configuración (a lo
 * sumo fases × roles), no filas por vehículo. Cada lectura va por
 * `readWithRetry`: un error no se pinta como «sin roles» ni «sin concesiones»
 * (deuda 3c de `docs/PLAN.md`). Las tablas puente, `roles`,
 * `role_permissions` y `permissions` las abre la RLS a cualquier autenticado.
 *
 * **Sólo los roles no-sistema**: los de sistema no se ofrecen como adicionales
 * (el trigger de las tablas puente los rechaza; dueño y admin ya pueden
 * siempre y el asesor es su propia casilla).
 *
 * **Dominancia**: sale de `my_role_context().is_selectable`, la misma que
 * calcula la base con los permisos REALES y que exigen las dos RPC al dar o
 * quitar un rol. Si miente, la RPC rechaza con 42501: la pantalla sólo la usa
 * para deshabilitar con el motivo en vez de dejar tocar y fallar. El motivo
 * son los permisos del rol que faltan en `getEffectivePermissions()` (la
 * puerta única del frontend, como en `queries/roles.ts`): bajo una
 * perspectiva simulada puede nombrar de más —permisos que la persona sí tiene
 * pero la perspectiva no—, nunca de menos, y un rol no dominado tiene siempre
 * al menos uno.
 */
export async function getFlowRoleGrants(): Promise<FlowRoleGrants> {
  const supabase = await createClient()

  const [
    roles,
    rolePermissions,
    permissions,
    stateRows,
    transitionRows,
    context,
    mine,
  ] = await Promise.all([
    readWithRetry('roles', () =>
      supabase
        .from('roles')
        .select('id, key, name, is_system, sort_order')
        .order('sort_order', { ascending: false })
        .order('name'),
    ),
    readWithRetry('role_permissions', () =>
      supabase.from('role_permissions').select('role_id, permission_key'),
    ),
    readWithRetry('permissions', () =>
      supabase.from('permissions').select('key, name'),
    ),
    readWithRetry('vehicle_state_allowed_roles', () =>
      supabase.from('vehicle_state_allowed_roles').select('state_id, role_id'),
    ),
    readWithRetry('vehicle_state_transition_allowed_roles', () =>
      supabase
        .from('vehicle_state_transition_allowed_roles')
        .select('transition_id, role_id'),
    ),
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

  const allRoles = roles ?? []
  const options: FlowRoleOption[] = allRoles
    .filter((r) => !r.is_system)
    .map((r) => {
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

  // H8: quién ve toda la logística y quién mueve a cualquier fase, para el aviso de «Revisar»
  // de las claves de aduana. Los de sistema van por su `key` (es lo que guarda `allowed_roles`).
  const holders = (permission: string) => {
    const withKey = allRoles.filter((r) =>
      (keysByRole.get(r.id) ?? []).includes(permission),
    )
    return {
      system: withKey
        .filter((r) => r.is_system && isUserRole(r.key))
        .map((r) => r.key as UserRole),
      roleIds: withKey.filter((r) => !r.is_system).map((r) => r.id),
    }
  }

  return {
    roles: options,
    byState: groupIds(stateRows ?? [], 'state_id'),
    byTransition: groupIds(transitionRows ?? [], 'transition_id'),
    logisticsAccess: {
      readAll: holders('logistics.read.all'),
      transitionAny: holders('logistics.state.transition.any'),
    },
  }
}

function isUserRole(key: string): key is UserRole {
  return key === 'owner' || key === 'admin' || key === 'advisor'
}

export function groupIds<K extends string>(
  rows: ({ role_id: string } & Record<K, string>)[],
  by: K,
): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const row of rows) {
    const list = out[row[by]]
    if (list) {
      list.push(row.role_id)
    } else {
      out[row[by]] = [row.role_id]
    }
  }
  return out
}
