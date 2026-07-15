import { cache } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import type { Profile } from '@/types/database'

/**
 * Returns the authenticated user's profile, or null. Cached per request so
 * multiple Server Components can call it without extra round-trips.
 */
export const getCurrentProfile = cache(async (): Promise<Profile | null> => {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return null
  }

  const { data } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single<Profile>()

  return data ?? null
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
