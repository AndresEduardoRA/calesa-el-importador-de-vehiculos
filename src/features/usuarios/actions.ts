'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import type { UserRole } from '@/types/database'

export async function setUserRole(userId: string, role: UserRole) {
  const supabase = await createClient()
  const { error } = await supabase.rpc('set_user_role', {
    p_user_id: userId,
    p_role: role,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/usuarios')
  return { ok: true }
}

export async function setUserBlocked(
  userId: string,
  blocked: boolean,
  reason: string | null,
) {
  const supabase = await createClient()
  const { error } = await supabase.rpc('set_user_blocked', {
    p_user_id: userId,
    p_blocked: blocked,
    ...(reason != null ? { p_reason: reason } : {}),
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/usuarios')
  return { ok: true }
}

export async function reassignAdvisor(
  advisorId: string,
  toAdvisorId: string | null,
) {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('reassign_advisor', {
    p_advisor_id: advisorId,
    ...(toAdvisorId ? { p_to_advisor_id: toAdvisorId } : {}),
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/usuarios')
  return {
    ok: true,
    result: data as { leads_transferred: number; importer_id: string },
  }
}

export async function setImporterProfile(profileId: string | null) {
  const supabase = await createClient()
  const { error } = await supabase
    .from('app_settings')
    .update({ importer_profile_id: profileId })
    .eq('id', 1)
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/usuarios')
  return { ok: true }
}
