import 'server-only'

import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { getCurrentProfile } from '@/features/auth/lib/auth'
import { readWithRetry } from '@/lib/supabase/read-retry'

/** Un rol del catálogo `public.roles` con las banderas del usuario actual. */
export interface RoleContextEntry {
  /** `roles.key` — 'owner' | 'admin' | 'advisor' | la key de un rol aditivo. */
  key: string
  /** `roles.name` — etiqueta visible, editable desde la BD. */
  name: string
  /** `roles.color` — hex `#rrggbb`. NULL en los 3 roles de sistema. */
  color: string | null
  sortOrder: number
  isSystem: boolean
  /** El usuario tiene este rol asignado (`user_roles`). */
  isAssigned: boolean
  /** Es su rol base — el que espeja `profiles.role`. */
  isPrimary: boolean
  /** Lo domina (`permisos(R) ⊆ permisos(yo)`) ⇒ puede adoptarlo como perspectiva. */
  isSelectable: boolean
}

/**
 * El catálogo de roles con las banderas del usuario actual, en una sola
 * llamada. Reemplaza dos constantes hardcodeadas en TypeScript:
 * el retículo `ALLOWED` de perspectivas y las etiquetas por rol.
 *
 * `isSelectable` es la regla de dominancia de §4.5 calculada en SQL, la misma
 * que gobernará el otorgamiento de roles cuando lleguen sus RPC. Con el seed
 * vigente reproduce exactamente el retículo que reemplaza
 * (`advisor ⊆ admin ⊆ owner`), incluido el requisito de que un owner pueda
 * simular "asesor" **sin tener ese rol asignado**.
 *
 * `React.cache()`: una llamada por request.
 */
export const getRoleContext = cache(async (): Promise<RoleContextEntry[]> => {
  const supabase = await createClient()
  // Mismo criterio que `getEffectivePermissions()`: un fallo de la RPC lanza
  // (tras un reintento ante un fallo transitorio) en vez de volverse «sin roles».
  const data = await readWithRetry('my_role_context', () =>
    supabase.rpc('my_role_context'),
  )

  return (data ?? []).map((r) => ({
    key: r.role_key,
    name: r.role_name,
    // El generador de tipos no marca nullable las columnas de un RETURNS
    // TABLE; `roles.color` sí lo es (los 3 roles de sistema lo tienen en NULL).
    color: (r.role_color as string | null) ?? null,
    sortOrder: r.sort_order,
    isSystem: r.is_system,
    isAssigned: r.is_assigned,
    isPrimary: r.is_primary,
    isSelectable: r.is_selectable,
  }))
})

/**
 * El rol que muestra la insignia. Con multi-rol es **el rol aditivo asignado
 * de mayor `sort_order`**, y cae al rol base si no hay ninguno: un asesor con
 * el rol "Asesor de logística" se ve como "Asesor de logística".
 *
 * Devuelve `null` si no hay sesión o si el catálogo no tiene el rol base — el
 * llamante decide el fallback (hoy, la etiqueta estática del enum).
 */
export const getDisplayRole = cache(
  async (): Promise<RoleContextEntry | null> => {
    const [profile, roles] = await Promise.all([
      getCurrentProfile(),
      getRoleContext(),
    ])
    if (!profile) {
      return null
    }

    const additive = roles
      .filter((r) => r.isAssigned && !r.isSystem)
      .sort((a, b) => b.sortOrder - a.sortOrder)[0]

    return additive ?? roles.find((r) => r.key === profile.role) ?? null
  },
)
