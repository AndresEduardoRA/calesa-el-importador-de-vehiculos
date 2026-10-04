import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { getRoleContext } from '@/features/auth/lib/roles'
import type { FlowRoleGrants } from '@/features/configuracion/lib/flow-role-rules'
import {
  partDocumentTypeAsDocumentType,
  partRequirementAsFlowRequirement,
  partStateAsFlowState,
  partTransitionAsFlowTransition,
} from '@/features/configuracion/lib/part-flow-data'
import type { FlujosData } from './flujos'
import { getFlowConnectionsData } from './flujos-conexiones'

/** La clave que da derecho a mover un repuesto de fase (B3b la hace cumplir). */
const ADVANCE_KEY = 'parts.item.advance'

/**
 * Todo lo que necesita la pestaña **Repuestos** de `/configuracion/flujos`
 * (B2b), con la misma forma que `getFlujosData()` para que la pantalla no sepa
 * de qué flujo viene: las filas de repuestos se adaptan con
 * `lib/part-flow-data.ts`.
 *
 * Lo que repuestos todavía **no** tiene, y por lo tanto va vacío (no es un
 * `null` que esconda un error):
 *  · `autoAssignCounts`: no hay autoclasificación de fases en repuestos.
 *  · Duraciones y umbral de demora: fuera de alcance (§13).
 *  · Documentos cargados por tipo: el catálogo de tipos de documento de repuestos es una
 *    página aparte (`/repuestos/catalogos`, `documentCatalog: 'page'`), que cuenta las
 *    referencias por valor (`get_parts_catalog_reference_counts`, ya incluye
 *    `part_item_documents` desde B6): esta pestaña no los necesita.
 *
 * **Conteos por fase (B4a)**: `vehicleCounts` (repuestos parados en la fase) e
 * `historyCounts` (repuestos que la tienen en su historial, de cualquiera de los
 * dos lados) salen de `part_flow_counts()`, una RPC de **agregados** con gate
 * `flows.parts.write` o `parts.project.read`. No son un `count` por la RLS de
 * `part_items`: quien abre esta pestaña con sólo `flows.parts.write` no lee
 * repuestos y la RLS le daría ceros falsos («no hay ningún repuesto acá») sobre
 * fases que sí tienen. Una sola llamada, no una por fase. Los nombres
 * `vehicleCounts`/`historyCounts` son los del contrato compartido con vehículos.
 *
 * Se lee todo entero: son catálogos de cardinalidad fija (una decena de fases),
 * como en vehículos.
 */
export async function getPartFlowData(): Promise<FlujosData> {
  const supabase = await createClient()

  const [
    { data: states },
    { data: transitions },
    { data: requirements },
    { data: documentTypes },
    { data: counts },
    roleGrants,
    connections,
  ] = await Promise.all([
    supabase
      .from('part_states')
      .select('*')
      .order('sort_order')
      .order('name')
      .order('id'),
    supabase.from('part_state_transitions').select('*'),
    supabase.from('part_state_requirements').select('*'),
    supabase
      .from('part_document_types')
      .select('*')
      .order('sort_order')
      .order('name'),
    supabase.rpc('part_flow_counts'),
    getPartFlowRoleGrants(),
    getFlowConnectionsData('parts'),
  ])

  const vehicleCounts: Record<string, number> = {}
  const historyCounts: Record<string, number> = {}
  for (const c of counts ?? []) {
    vehicleCounts[c.state_id] = Number(c.item_count)
    historyCounts[c.state_id] = Number(c.history_count)
  }

  return {
    states: (states ?? []).map(partStateAsFlowState),
    transitions: (transitions ?? []).map(partTransitionAsFlowTransition),
    requirements: (requirements ?? []).map(partRequirementAsFlowRequirement),
    documentTypes: (documentTypes ?? []).map(partDocumentTypeAsDocumentType),
    vehicleCounts,
    historyCounts,
    autoAssignCounts: {},
    documentUsageCounts: {},
    documentReferenceCounts: {},
    roleGrants,
    connections,
    durations: [],
    staleDefaultDays: 0,
  }
}

/**
 * Los roles que se pueden conceder en una fase de repuestos y quién los tiene
 * (§4.3). A diferencia de `getFlowRoleGrants` (vehículos):
 *
 *  · **Se ofrecen todos los roles, también los de sistema**: no hay enum que los
 *    cubra, y «dueño» o «asesor» son roles como cualquier otro para esta regla.
 *  · Hay una sola tabla (`part_state_allowed_roles`), sin concesiones por
 *    transición.
 *  · Trae `advanceHolders`: por cada persona activa que tiene la clave
 *    `parts.item.advance`, los ids de todos sus roles — para avisar «nadie
 *    puede mover hasta acá» cuando una fase queda restringida a roles que
 *    ninguna de ellas tiene. Sale de las mismas tablas que `my_permissions()`
 *    (`user_roles ⋈ role_permissions`), todas de lectura abierta a
 *    `authenticated`; las personas bloqueadas no cuentan (no pueden mover nada).
 *
 * **Dominancia**: igual que en vehículos, sale de `my_role_context()` (la
 * calculada en SQL con los permisos reales, la que exigen las RPC al dar o
 * quitar un rol). La pantalla sólo la usa para deshabilitar con el motivo.
 */
async function getPartFlowRoleGrants(): Promise<FlowRoleGrants> {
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
    supabase.from('part_state_allowed_roles').select('state_id, role_id'),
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

  const rolesWithKey = new Set(
    (rolePermissions ?? [])
      .filter((rp) => rp.permission_key === ADVANCE_KEY)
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

  return { roles: options, byState, byTransition: {}, advanceHolders }
}
