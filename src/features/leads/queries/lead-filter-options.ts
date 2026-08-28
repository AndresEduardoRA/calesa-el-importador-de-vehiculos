import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getMyLeadTags } from '@/features/leads/queries/lead-tags'
import { getActiveLeadOrigins } from '@/features/leads/queries/lead-origins'
import type { LeadOriginRow, LeadTag } from '@/types/database'

/**
 * Techo de filas leídas para deducir ciudades y países distintos. Se leen solo
 * esas dos columnas y **siempre desde `leads_safe`**, así que la RLS decide qué
 * ve cada asesor: el panel nunca revela ubicaciones de leads ajenos.
 */
const DISTINCT_SCAN_LIMIT = 2000

export interface LeadFilterOptions {
  cities: string[]
  countries: string[]
  tags: LeadTag[]
  origins: LeadOriginRow[]
}

export async function getLeadFilterOptions(): Promise<LeadFilterOptions> {
  const supabase = await createClient()

  const [locationsRes, tags, origins] = await Promise.all([
    supabase
      .from('leads_safe')
      .select('city, country')
      .order('created_at', { ascending: false })
      .limit(DISTINCT_SCAN_LIMIT),
    getMyLeadTags(),
    getActiveLeadOrigins(),
  ])

  const cities = new Set<string>()
  const countries = new Set<string>()
  for (const row of locationsRes.data ?? []) {
    addClean(cities, row.city)
    addClean(countries, row.country)
  }

  return {
    cities: sorted(cities),
    countries: sorted(countries),
    tags,
    origins,
  }
}

function addClean(set: Set<string>, value: string | null) {
  const v = value?.trim()
  if (v) {
    set.add(v)
  }
}

function sorted(set: Set<string>): string[] {
  return [...set].sort((a, b) => a.localeCompare(b, 'es'))
}
