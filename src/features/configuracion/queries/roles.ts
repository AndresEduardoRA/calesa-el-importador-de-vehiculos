import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { readWithRetry } from '@/lib/supabase/read-retry'
import { getRoleContext } from '@/features/auth/lib/roles'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import type { RoleFlowsData } from '@/features/configuracion/lib/role-flows'
import type { RbacPermission, RbacRole } from '@/types/database'
import { getRoleFlowsData } from './role-flows'

/** Un rol del catálogo con todo lo que la pantalla necesita para dibujarlo. */
export interface RoleAdminRow {
  id: string
  /** `roles.key` — inmutable para todos los roles (ver `rbac_update_role`). */
  key: string
  name: string
  description: string | null
  /** Hex `#rrggbb`, o NULL en los roles de sistema (usan tokens CSS). */
  color: string | null
  isSystem: boolean
  sortOrder: number
  /** Las claves que el rol otorga hoy. */
  permissionKeys: string[]
  /** Cuántas personas lo tienen asignado (`user_roles`). */
  userCount: number
  /**
   * Dominancia (§4.5): `permisos(rol) ⊆ permisos(yo)`. Sale de
   * `my_role_context().is_selectable`, o sea **calculada en SQL** y con los
   * permisos REALES, que es exactamente lo que aplican las seis RPC.
   */
  isDominated: boolean
}

/** Una entrada del catálogo de permisos. **Fijo por código** (§4.6). */
export interface PermissionCatalogEntry {
  key: string
  module: string
  name: string
  description: string
  /** Dónde se aplica de verdad. Es lo que vuelve honesto al catálogo. */
  enforcedAt: string
  sortOrder: number
}

export interface RolesAdminData {
  roles: RoleAdminRow[]
  permissions: PermissionCatalogEntry[]
  /**
   * Los permisos del usuario con los que la matriz decide qué interruptor se
   * puede tocar. Salen de `getEffectivePermissions()`, **la puerta única**.
   *
   * ⚠ La base compara la dominancia contra los permisos REALES
   * (`my_permissions()`), nunca contra la perspectiva (§6.4). O sea que este
   * conjunto puede ser **más chico** que el que aplica el servidor, y la
   * diferencia siempre cae del lado seguro: la interfaz puede deshabilitar un
   * toggle que el servidor habría aceptado, nunca al revés.
   *
   * Hoy la diferencia es vacía en esta pantalla: para verla hay que tener
   * `rbac.role.read`, que solo otorga el rol `owner`, y un dueño que no simula
   * tiene efectivos = reales. Si mañana existe un rol aditivo con
   * `rbac.role.read` y menos claves, simularlo mostrará esos toggles
   * deshabilitados — que es lo mismo que hace el resto de la aplicación bajo
   * una perspectiva, y es preferible a resolver permisos por un segundo camino.
   */
  myPermissionKeys: string[]
  /**
   * Cuántas personas pueden administrar permisos hoy
   * (`rbac_permission_admin_count()`): perfiles no bloqueados con
   * `rbac.role.write` Y `rbac.user_role.write`. Alimenta el aviso permanente
   * de §9.3.
   */
  permissionAdminCount: number
  /**
   * Las fases y concesiones de USA, China y Repuestos, para el bloque «Flujos»
   * (`describeRoleInFlows`, docs/flujos-por-origen.md §6.4).
   */
  flows: RoleFlowsData
}

/**
 * Todo lo que consume la pantalla de roles y permisos, en un solo viaje.
 *
 * Las cuatro tablas del RBAC son de **lectura abierta** a `authenticated`
 * (`USING (true)`), así que se leen directo; la escritura no tiene ni política
 * ni `GRANT` y pasa exclusivamente por las seis RPC de
 * `actions/role-actions.ts`.
 */
export async function getRolesAdminData(): Promise<RolesAdminData> {
  const supabase = await createClient()

  // Cada lectura va por `readWithRetry`: un 502 no se pinta como «sin roles»,
  // «sin permisos» ni «nadie puede administrar permisos» (deuda 3b/3c de
  // `docs/PLAN.md`); se reintenta una vez y, si sigue, lanza.
  const [
    roles,
    rolePermissions,
    userRoles,
    permissions,
    adminCount,
    flows,
    context,
    mine,
  ] = await Promise.all([
    readWithRetry('roles', () =>
      supabase
        .from('roles')
        .select('*')
        .order('sort_order', { ascending: false })
        .order('key')
        .returns<RbacRole[]>(),
    ),
    readWithRetry('role_permissions', () =>
      supabase
        .from('role_permissions')
        .select('role_id, permission_key')
        .returns<{ role_id: string; permission_key: string }[]>(),
    ),
    readWithRetry('user_roles', () =>
      supabase
        .from('user_roles')
        .select('role_id')
        .returns<{ role_id: string }[]>(),
    ),
    readWithRetry('permissions', () =>
      supabase
        .from('permissions')
        .select('*')
        .order('module')
        .order('sort_order')
        .returns<RbacPermission[]>(),
    ),
    readWithRetry('rbac_permission_admin_count', () =>
      supabase.rpc('rbac_permission_admin_count'),
    ),
    getRoleFlowsData(),
    getRoleContext(),
    getEffectivePermissions(),
  ])

  const keysByRole = new Map<string, string[]>()
  for (const rp of rolePermissions ?? []) {
    const list = keysByRole.get(rp.role_id)
    if (list) {
      list.push(rp.permission_key)
    } else {
      keysByRole.set(rp.role_id, [rp.permission_key])
    }
  }

  const usersByRole = new Map<string, number>()
  for (const ur of userRoles ?? []) {
    usersByRole.set(ur.role_id, (usersByRole.get(ur.role_id) ?? 0) + 1)
  }

  // La dominancia viene de `my_role_context()`, que la calcula en SQL para
  // todo el catálogo de una sola vez. `rbac_role_is_dominated_by_me()` da la
  // misma respuesta pero de a un rol: acá serían N llamadas para el mismo dato.
  const dominatedByKey = new Map(context.map((r) => [r.key, r.isSelectable]))

  return {
    roles: (roles ?? []).map((r) => ({
      id: r.id,
      key: r.key,
      name: r.name,
      description: r.description,
      color: r.color,
      isSystem: r.is_system,
      sortOrder: r.sort_order,
      permissionKeys: (keysByRole.get(r.id) ?? []).sort(),
      userCount: usersByRole.get(r.id) ?? 0,
      isDominated: dominatedByKey.get(r.key) ?? false,
    })),
    permissions: (permissions ?? []).map((p) => ({
      key: p.key,
      module: p.module,
      name: p.name,
      description: p.description,
      enforcedAt: p.enforced_at,
      sortOrder: p.sort_order,
    })),
    myPermissionKeys: [...mine],
    permissionAdminCount: adminCount ?? 0,
    flows,
  }
}
