import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { getRoleContext } from '@/features/auth/lib/roles'
import type { Profile, AppSettings } from '@/types/database'
import type { AssignableRole } from '@/features/usuarios/types'

export type UsuariosData = {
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
}

export async function getUsuariosData(): Promise<UsuariosData> {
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
  }
}
