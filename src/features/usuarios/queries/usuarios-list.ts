import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { Profile, AppSettings } from '@/types/database'

export type UsuariosData = {
  users: Profile[]
  importerProfileId: string | null
}

export async function getUsuariosData(): Promise<UsuariosData> {
  const supabase = await createClient()

  const [{ data: users }, { data: settings }] = await Promise.all([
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
  ])

  return {
    users: users ?? [],
    importerProfileId: settings?.importer_profile_id ?? null,
  }
}
