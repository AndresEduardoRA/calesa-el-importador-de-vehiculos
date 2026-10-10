import { cache } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { readSessionUser } from '@/lib/supabase/claims'
import { readWithRetry } from '@/lib/supabase/read-retry'
import type { Profile } from '@/types/database'

/**
 * Returns the authenticated user's profile, or null. Cached per request so
 * multiple Server Components can call it without extra round-trips.
 *
 * `null` significa **sin sesión o sin perfil**, nunca «falló la lectura»: un
 * 502 en `auth.getClaims()` o en `profiles` se leía como no autenticado y
 * `requireProfile()` mandaba al login a alguien con sesión (que el proxy
 * devuelve a `/dashboard`: un bucle). Ahora una falla transitoria se reintenta
 * una vez y, si persiste, lanza para que la muestre el error boundary. Lo que
 * sí es «null» de verdad: un 4xx de auth (sin sesión, JWT inválido) y el
 * `PGRST116` de `.single()` cuando no hay fila.
 */
export const getCurrentProfile = cache(async (): Promise<Profile | null> => {
  const supabase = await createClient()

  // `getClaims` verifica el JWT en local (JWKS cacheado): no hay un GET a
  // `/auth/v1/user` por request. Sólo sale a la red si el JWKS no está en
  // memoria o si hay que refrescar un token por vencer; ahí aplica el mismo
  // reintento de siempre. Con HS256 (la base local) cae solo a `getUser()`.
  const user = await readWithRetry(
    'auth.getClaims',
    () => readSessionUser(supabase),
    { tolerate: (_error, status) => status >= 400 && status < 500 },
  )
  if (!user) {
    return null
  }

  return readWithRetry(
    'profiles.select',
    () =>
      supabase.from('profiles').select('*').eq('id', user.id).single<Profile>(),
    { tolerate: (error) => error.code === 'PGRST116' },
  )
})

/** Like getCurrentProfile but redirects to /login if unauthenticated. */
export async function requireProfile(): Promise<Profile> {
  const profile = await getCurrentProfile()
  if (!profile) {
    redirect('/auth/login')
  }
  if (profile.is_blocked) {
    redirect('/bloqueado')
  }
  return profile
}

/**
 * Comprueba que el usuario sea admin u owner **sin redirigir**. Devuelve el
 * mensaje de error, o `null` si tiene permiso. Para server actions que se
 * llaman desde el cliente y devuelven `{ error }` (a diferencia de
 * `requireRole`, cuyo `redirect` no tiene sentido en ese contexto).
 */
export async function checkAdminOrOwner(): Promise<string | null> {
  const profile = await getCurrentProfile()
  if (!profile || profile.is_blocked) {
    return 'No autenticado'
  }
  if (profile.role !== 'admin' && profile.role !== 'owner') {
    return 'Sin permisos'
  }
  return null
}

/** Redirects unless the profile has one of the allowed roles. */
export async function requireRole(
  ...roles: Profile['role'][]
): Promise<Profile> {
  const profile = await requireProfile()
  if (!roles.includes(profile.role)) {
    redirect('/dashboard')
  }
  return profile
}
