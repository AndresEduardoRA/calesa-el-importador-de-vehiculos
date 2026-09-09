import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { Port } from '@/types/database'

export async function getPortsData(): Promise<Port[]> {
  const supabase = await createClient()
  const { data } = await supabase.from('ports').select('*').order('name')
  return data ?? []
}
