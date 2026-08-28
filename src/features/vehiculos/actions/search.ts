'use server'

import { createClient } from '@/lib/supabase/server'
import { escapeLikePattern, quoteFilterValue } from '@/lib/search-pattern'
import type { Vehicle } from '@/types/database'

// ── Search vehicles by name or lot ─────────────────────────────────────────

export async function searchVehicles(query: string): Promise<{
  vehicles: Pick<Vehicle, 'id' | 'lot' | 'name' | 'image_url'>[]
}> {
  const clean = query.trim()
  if (clean.length < 2) {
    return { vehicles: [] }
  }
  const supabase = await createClient()
  const pattern = quoteFilterValue(`%${escapeLikePattern(clean)}%`)
  const { data } = await supabase
    .from('vehicles')
    .select('id, lot, name, image_url')
    .is('deleted_at', null)
    .or(`name.ilike.${pattern},lot.ilike.${pattern}`)
    .order('name')
    .limit(5)
  return { vehicles: data ?? [] }
}
