import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { getRoleContext } from '@/features/auth/lib/roles'
import type { Profile, AppSettings } from '@/types/database'

/**
 * Un rol del catálogo, tal como lo necesita el editor de roles del drawer.
 *
 * `isSystem` decide **cómo** se asigna, no solo cómo se ve:
 *
 * - **de sistema** ⇒ es el rol BASE. Asignarlo reemplaza al anterior (escribe
 *   `profiles.role` y el sincronizador de la Fase 1 borra el rol viejo), no se
 *   acumula, y no se revoca: se reemplaza por otro.
 * - **aditivo** ⇒ se suma como secundario y sobrevive a los cambios de rol
 *   base. Mientras `profiles.role` siga siendo el enum, un rol aditivo **no
 *   puede ser primario** — la base lo enforza con el guardarraíl
 *   `is_primary ⟺ is_system`, y la interfaz no lo ofrece siquiera.
 */
export interface AssignableRole {
  id: string
  key: string
  name: string
  /** Hex, o NULL en los roles de sistema (su insignia usa tokens CSS). */
  color: string | null
  isSystem: boolean
  sortOrder: number
  /** `permisos(rol) ⊆ permisos(yo)` — §4.5, calculada en SQL. */
  isDominated: boolean
}

export type EquipoData = {
  users: Profile[]
  importerProfileId: string | null
  /** El catálogo de roles con la dominancia del usuario actual. */
  roles: AssignableRole[]
  /** `profiles.id` → los `roles.id` que tiene asignados (base + aditivos). */
  assignments: Record<string, string[]>
  /**
   * Cuántas personas pueden administrar permisos hoy (§9.1). Con 1 o 0, las
   * operaciones de esta pantalla que se lo quiten a la última pueden abortar
   * la transacción entera: se avisa antes de intentarlo.
   */
  permissionAdminCount: number
  /**
   * Leads activos por persona (`lead_advisors.advisor_id`, sin `revoked_at`).
   * El trigger `trg_create_lead_owner_advisor` ya inserta ahí a quien crea un
   * lead, así que el conteo cubre "creó" y "le asignaron" sin unir dos
   * fuentes. Para la columna "Cartera" del drawer/tabla.
   */
  leadCounts: Record<string, number>
}

export async function getEquipoData(): Promise<EquipoData> {
  const supabase = await createClient()

  const [
    { data: users },
    { data: settings },
    { data: roles },
    { data: userRoles },
    { data: adminCount },
    context,
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: true })
      .returns<Profile[]>(),
    supabase
      .from('app_settings')
      .select('importer_profile_id')
      .eq('id', 1)
      .maybeSingle<Pick<AppSettings, 'importer_profile_id'>>(),
    supabase
      .from('roles')
      .select('id, key, name, color, is_system, sort_order')
      .order('sort_order', { ascending: false })
      .order('key')
      .returns<
        {
          id: string
          key: string
          name: string
          color: string | null
          is_system: boolean
          sort_order: number
        }[]
      >(),
    supabase
      .from('user_roles')
      .select('user_id, role_id')
      .returns<{ user_id: string; role_id: string }[]>(),
    supabase.rpc('rbac_permission_admin_count'),
    // La dominancia (§4.5), calculada en SQL para todo el catálogo de una sola
    // vez. Es la misma regla que aplican `rbac_grant_role` /
    // `rbac_revoke_role`, así que la interfaz ofrece exactamente lo que el
    // servidor va a aceptar en vez de dejar que falle.
    getRoleContext(),
  ])

  const dominatedByKey = new Map(context.map((r) => [r.key, r.isSelectable]))

  const assignments: Record<string, string[]> = {}
  for (const ur of userRoles ?? []) {
    const list = assignments[ur.user_id]
    if (list) {
      list.push(ur.role_id)
    } else {
      assignments[ur.user_id] = [ur.role_id]
    }
  }

  // Conteo de "Cartera" acotado por persona (`count: 'exact', head: true`),
  // no un `.select('advisor_id')` sin límite: el equipo es chico (decenas),
  // así que N conteos en paralelo es proporcional, y evita el riesgo de
  // truncamiento silencioso de PostgREST que tendría un scan completo de
  // `lead_advisors`. Mismo patrón que `countOrNull()` en
  // `config-hub-metadata.ts`.
  const leadCountEntries = await Promise.all(
    (users ?? []).map(async (u) => {
      const { count } = await supabase
        .from('lead_advisors')
        .select('lead_id', { count: 'exact', head: true })
        .eq('advisor_id', u.id)
        .is('revoked_at', null)
      return [u.id, count ?? 0] as const
    }),
  )

  return {
    users: users ?? [],
    importerProfileId: settings?.importer_profile_id ?? null,
    roles: (roles ?? []).map((r) => ({
      id: r.id,
      key: r.key,
      name: r.name,
      color: r.color,
      isSystem: r.is_system,
      sortOrder: r.sort_order,
      isDominated: dominatedByKey.get(r.key) ?? false,
    })),
    assignments,
    permissionAdminCount: adminCount ?? 0,
    leadCounts: Object.fromEntries(leadCountEntries),
  }
}
