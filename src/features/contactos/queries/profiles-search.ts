import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { escapeLikePattern } from '@/lib/search-pattern'
import type { Profile } from '@/types/database'

export async function searchProfiles(
  query: string,
  offset: number,
  limit = 8,
): Promise<{
  items: Pick<Profile, 'id' | 'full_name' | 'role'>[]
  hasMore: boolean
}> {
  const supabase = await createClient()
  const pattern = `%${escapeLikePattern(query)}%`
  const { data } = await supabase
    .from('profiles')
    .select('id, full_name, role')
    .ilike('full_name', pattern)
    .order('full_name', { ascending: true })
    .range(offset, offset + limit)
  const items = data ?? []
  const hasMore = items.length > limit
  return { items: items.slice(0, limit), hasMore }
}
