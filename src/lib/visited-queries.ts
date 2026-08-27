import 'server-only'
import { createClient } from '@/lib/supabase/server'

export interface VisitedInit {
  /** `${kind}:${entityId}` → timestamp en ms de la última visita. */
  entries: Record<string, number>
  /** Ventana de vigencia configurada (`app_settings.visited_ttl_hours`). */
  ttlHours: number
}

/**
 * Historial de "visto" del usuario autenticado, ya filtrado por la ventana
 * de vigencia vigente. La RLS de `visited_items` restringe a filas propias,
 * así que no hace falta filtrar por usuario acá.
 *
 * Lo llaman los layouts autenticados `(dashboard)` y `(logistica)` para
 * hidratar `ProfileProvider` — ver `@/lib/visited-store#hydrateVisited`.
 */
export async function getVisitedInit(): Promise<VisitedInit> {
  const supabase = await createClient()

  const { data: settings, error: settingsError } = await supabase
    .from('app_settings')
    .select('visited_ttl_hours')
    .eq('id', 1)
    .maybeSingle()
  if (settingsError) {
    console.error('getVisitedInit settings', settingsError)
  }
  const ttlHours = settings?.visited_ttl_hours ?? 36
  const cutoff = new Date(Date.now() - ttlHours * 3_600_000).toISOString()

  const { data, error } = await supabase
    .from('visited_items')
    .select('kind, entity_id, visited_at')
    .gte('visited_at', cutoff)
  if (error) {
    console.error('getVisitedInit items', error)
  }

  const entries: Record<string, number> = {}
  for (const row of data ?? []) {
    entries[`${row.kind}:${row.entity_id}`] = new Date(row.visited_at).getTime()
  }

  return { entries, ttlHours }
}
