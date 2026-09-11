import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { WebTestimonial } from '@/types/database'

export interface LeadOption {
  id: string
  full_name: string
}

export interface WebTestimonialsData {
  testimonials: WebTestimonial[]
  /** Leads referenciados por `lead_id`, para mostrar su nombre en el listado
   * y precargar el combobox al editar — `leads_safe`, misma vista que usa
   * `searchLeads()` (`@/features/leads/actions`). */
  leadsById: Record<string, LeadOption>
  loadError: string | null
}

export async function getWebTestimonialsData(): Promise<WebTestimonialsData> {
  const supabase = await createClient()

  const { data: testimonials, error } = await supabase
    .from('web_testimonials')
    .select('*')
    .order('sort_order', { ascending: true })

  const leadIds = [
    ...new Set(
      (testimonials ?? [])
        .map((t) => t.lead_id)
        .filter((id): id is string => id != null),
    ),
  ]

  const { data: leads } =
    leadIds.length > 0
      ? await supabase
          .from('leads_safe')
          .select('id, full_name')
          .in('id', leadIds)
      : { data: [] as (LeadOption | { id: null; full_name: null })[] }

  return {
    testimonials: testimonials ?? [],
    leadsById: Object.fromEntries(
      (leads ?? [])
        .filter((l): l is LeadOption => l.id != null && l.full_name != null)
        .map((l) => [l.id, l]),
    ),
    loadError: error?.message ?? null,
  }
}
