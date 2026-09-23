'use server'

import { createClient } from '@/lib/supabase/server'
import { escapeLikePattern, quoteFilterValue } from '@/lib/search-pattern'
import type { VehicleSearchPage } from '@/features/vehiculos/types'

const VEHICLE_SEARCH_PAGE_SIZE = 20

interface VehicleSearchRow {
  id: string
  lot: string
  name: string
  image_url: string | null
  current_state:
    { name: string; color: string } | { name: string; color: string }[] | null
}

// ── List/search vehicles by name or lot ────────────────────────────────────

export async function searchVehicles(
  query: string,
  offset = 0,
): Promise<VehicleSearchPage> {
  const clean = query.trim()
  const supabase = await createClient()
  let request = supabase
    .from('vehicles')
    .select(
      'id, lot, name, image_url, current_state:vehicle_states!vehicles_current_state_fk(name, color)',
    )
    .is('deleted_at', null)
    .order('name')
    .order('id')
    .range(offset, offset + VEHICLE_SEARCH_PAGE_SIZE)

  if (clean) {
    const pattern = quoteFilterValue(`%${escapeLikePattern(clean)}%`)
    request = request.or(`name.ilike.${pattern},lot.ilike.${pattern}`)
  }

  const { data } = await request.returns<VehicleSearchRow[]>()
  const rows = data ?? []
  return {
    items: rows.slice(0, VEHICLE_SEARCH_PAGE_SIZE).map((row) => {
      const state = Array.isArray(row.current_state)
        ? row.current_state[0]
        : row.current_state
      return {
        id: row.id,
        lot: row.lot,
        name: row.name,
        image_url: row.image_url,
        current_state_name: state?.name ?? null,
        current_state_color: state?.color ?? null,
      }
    }),
    hasMore: rows.length > VEHICLE_SEARCH_PAGE_SIZE,
  }
}
