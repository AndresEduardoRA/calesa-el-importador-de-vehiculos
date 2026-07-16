'use server'

import { createClient } from '@/lib/supabase/server'
import type { LeadSafe, Vehicle } from '@/types/database'

// ── Search leads ────────────────────────────────────────────────────────────

const LEAD_PAGE = 30

export async function searchLeads(
  query: string,
  offset = 0,
): Promise<{ leads: Pick<LeadSafe, 'id' | 'full_name'>[]; hasMore: boolean }> {
  const supabase = await createClient()
  let q = supabase
    .from('leads_safe')
    .select('id, full_name')
    .order('full_name')
    .range(offset, offset + LEAD_PAGE - 1)
  if (query.trim()) {
    q = q.ilike('full_name', `%${query.trim()}%`)
  }
  const { data, error } = await q
  if (error) {
    return { leads: [], hasMore: false }
  }
  const leads = data ?? []
  return { leads, hasMore: leads.length === LEAD_PAGE }
}

// ── Search vehicles by name or lot ─────────────────────────────────────────

export async function searchVehicles(query: string): Promise<{
  vehicles: Pick<Vehicle, 'id' | 'lot' | 'name' | 'image_url'>[]
}> {
  const clean = query.trim()
  if (clean.length < 2) {
    return { vehicles: [] }
  }
  const supabase = await createClient()
  const { data } = await supabase
    .from('vehicles')
    .select('id, lot, name, image_url')
    .is('deleted_at', null)
    .or(`name.ilike.%${clean}%,lot.ilike.%${clean}%`)
    .order('name')
    .limit(5)
  return { vehicles: data ?? [] }
}
