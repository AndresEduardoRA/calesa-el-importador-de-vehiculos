import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { asEnum, normalizeSearch } from '@/lib/utils'
import { Constants, type AuditLog, type LogAction } from '@/types/database'
import { rangoStartISO } from '@/features/actividad/lib/date-range'
import { PAGE_SIZE, SEARCH_CAP } from '@/features/actividad/lib/pagination'

export type AuditLogRow = AuditLog & {
  actor: { full_name: string } | null
}

export interface AuditLogFilters {
  q?: string | undefined
  accion?: string | undefined
  rango?: string | undefined
  page?: string | undefined
}

export interface AuditLogPageResult {
  rows: AuditLogRow[] | null
  total: number
  page: number
  pageSize: number
  /** true mientras hay búsqueda de texto: la paginación real se desactiva. */
  searching: boolean
  searchCapped: boolean
  error: { message: string } | null
}

/**
 * Página de `audit_logs`, con el mismo comportamiento de antes (movido desde
 * `actividad/page.tsx`): con `q`, trae hasta `SEARCH_CAP` filas y filtra
 * client-side (incluye `actor.full_name`, un campo de join no filtrable en
 * SQL), sin paginación real; sin `q`, `range()` con `count: 'exact'`. Ambas
 * ramas aceptan `accion` (`log_action` real) y `rango` (recorte por
 * `created_at`, ver `rangoStartISO`).
 */
export async function getAuditLogPage(
  filters: AuditLogFilters,
): Promise<AuditLogPageResult> {
  const { q, accion, rango, page: pageParam } = filters
  const lq = q ? normalizeSearch(q.trim()) : ''
  const supabase = await createClient()
  const accionEnum = asEnum<LogAction>(
    accion,
    Constants.public.Enums.log_action,
  )
  const rangoStart = rangoStartISO(rango)

  if (lq) {
    let query = supabase
      .from('audit_logs')
      .select('*, actor:profiles!actor_id(full_name)')
      .order('created_at', { ascending: false })
      .limit(SEARCH_CAP)

    if (accionEnum) {
      query = query.eq('action', accionEnum)
    }
    if (rangoStart) {
      query = query.gte('created_at', rangoStart)
    }

    const { data, error } = await query
    const all = data as AuditLogRow[] | null
    const rows =
      all?.filter(
        (r) =>
          normalizeSearch(r.action).includes(lq) ||
          normalizeSearch(r.target_table ?? '').includes(lq) ||
          normalizeSearch(r.target_id ?? '').includes(lq) ||
          normalizeSearch(r.actor?.full_name ?? '').includes(lq),
      ) ?? null

    return {
      rows,
      total: rows?.length ?? 0,
      page: 1,
      pageSize: PAGE_SIZE,
      searching: true,
      searchCapped: (rows?.length ?? 0) >= SEARCH_CAP,
      error,
    }
  }

  const page = Math.max(1, parseInt(pageParam ?? '1', 10) || 1)
  const from = (page - 1) * PAGE_SIZE
  const to = from + PAGE_SIZE - 1

  let query = supabase
    .from('audit_logs')
    .select('*, actor:profiles!actor_id(full_name)', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to)

  if (accionEnum) {
    query = query.eq('action', accionEnum)
  }
  if (rangoStart) {
    query = query.gte('created_at', rangoStart)
  }

  const { data, count, error } = await query

  return {
    rows: data as AuditLogRow[] | null,
    total: count ?? 0,
    page,
    pageSize: PAGE_SIZE,
    searching: false,
    searchCapped: false,
    error,
  }
}
