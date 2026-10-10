import 'server-only'
import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import type { LeadTag } from '@/types/database'

/**
 * Etiquetas de lead del asesor actual, ordenadas por nombre.
 *
 * `cache()`: la página del listado la pide dos veces en el mismo render (la
 * lista y las opciones del filtro). El arreglo es compartido: quien lo recibe
 * no lo muta.
 */
export const getMyLeadTags = cache(async (): Promise<LeadTag[]> => {
  const supabase = await createClient()
  const { data } = await supabase.from('lead_tags').select('*').order('name')
  return data ?? []
})

/**
 * IDs de los leads que tienen **alguna** de las etiquetas dadas (OR entre
 * etiquetas). Un fallo se registra y devuelve vacío: el llamador lo convierte
 * en el centinela que no matchea nada, así el filtro falla cerrado.
 *
 * Lo comparten el listado (`getLeadsList`) y el tablero de oportunidades: es la
 * única parte del filtro de leads que no se puede expresar como predicado sobre
 * `leads_safe`, porque vive en la tabla puente.
 */
export async function getLeadIdsByTags(tagIds: string[]): Promise<string[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('lead_tag_assignments')
    .select('lead_id')
    .in('tag_id', tagIds)
  if (error) {
    console.error(
      '[leads] filtro por etiqueta: fallo leyendo lead_tag_assignments',
      error,
    )
  }
  return [...new Set((data ?? []).map((r) => r.lead_id))]
}

/** IDs de las etiquetas asignadas a un lead. */
export async function getLeadTagAssignments(leadId: string): Promise<string[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('lead_tag_assignments')
    .select('tag_id')
    .eq('lead_id', leadId)
  return (data ?? []).map((r) => r.tag_id)
}
