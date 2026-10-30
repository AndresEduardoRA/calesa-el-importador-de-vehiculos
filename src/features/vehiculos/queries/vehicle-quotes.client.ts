import { createClient } from '@/lib/supabase/client'
import { escapeLikePattern } from '@/lib/search-pattern'
import {
  onlyCoverPhoto,
  QUOTE_LINKS_COVER_SELECT,
  QUOTE_LINKS_SELECT,
} from '@/features/cotizaciones/queries/quote-select'
import type { QuoteWithLinks } from '@/features/cotizaciones/types'
import type { Vehicle } from '@/types/database'

export const VEHICLE_QUOTES_PAGE_SIZE = 10

export interface VehicleQuotesResult {
  items: QuoteWithLinks[]
  total: number
}

/**
 * A qué vehículo se enlazan las cotizaciones que se piden: la columna de
 * `quotes` y su id. Los tres orígenes tienen la suya (subasta USA, catálogo
 * China y unidad de Oficina) y los tres tienen índice sobre ella.
 */
export type QuoteLink =
  | {
      column: 'vehicle_id'
      /** El vehículo de subasta, que se reinyecta en cada fila (ver abajo). */
      vehicle: Vehicle
    }
  | { column: 'catalog_vehicle_id' | 'office_vehicle_id'; id: string }

type QuoteRow = Omit<QuoteWithLinks, 'vehicle' | 'lead'> & {
  vehicle?: QuoteWithLinks['vehicle']
  lead: { id: string | null; full_name: string | null } | null
}

/**
 * Página de cotizaciones de un vehículo, con búsqueda opcional por título
 * (fetch on-demand desde la ficha o el drawer). Nota: muchas cotizaciones no
 * tienen `title` propio — igual que `getLeadQuoteHistory`, la búsqueda solo
 * filtra por `title`.
 *
 * Una sola función para los tres orígenes: lo único que cambia es la columna
 * que se filtra y el SELECT.
 *
 * - **USA** usa `QUOTE_LINKS_SELECT`, que omite el embed del vehículo a propósito
 *   (la pantalla ya lo tiene): se reinyecta el `vehicle` de contexto en cada fila.
 * - **China y Oficina** usan `QUOTE_LINKS_COVER_SELECT`: las columnas de
 *   `QUOTE_LINKS_SELECT` más la portada (los embeds del listado de
 *   `/cotizaciones`, acotados por `onlyCoverPhoto`), sin el resto del detalle que
 *   las filas no leen. El vehículo de catálogo vive en sus propios embeds, así
 *   que `vehicle` queda `null`.
 *
 * Lanza si la lectura falla: quien llama decide cómo decirlo.
 */
export async function fetchQuotesByLink({
  link,
  page,
  q,
}: {
  link: QuoteLink
  page: number
  q?: string | undefined
}): Promise<VehicleQuotesResult> {
  const supabase = createClient()
  const safePage = Number.isFinite(page) ? Math.max(1, Math.trunc(page)) : 1
  const from = (safePage - 1) * VEHICLE_QUOTES_PAGE_SIZE
  const to = from + VEHICLE_QUOTES_PAGE_SIZE - 1
  const isUsa = link.column === 'vehicle_id'

  let query = supabase
    .from('quotes')
    .select(isUsa ? QUOTE_LINKS_SELECT : QUOTE_LINKS_COVER_SELECT, {
      count: 'exact',
    })
    .eq(link.column, isUsa ? link.vehicle.id : link.id)

  const trimmed = q?.trim()
  if (trimmed) {
    query = query.ilike('title', `%${escapeLikePattern(trimmed)}%`)
  }

  const ordered = query.order('created_at', { ascending: false })
  const { data, count, error } = await (
    isUsa ? ordered : onlyCoverPhoto(ordered)
  ).range(from, to)

  if (error) {
    throw new Error(`No se pudieron cargar las cotizaciones: ${error.message}`)
  }

  const rows = (data as unknown as QuoteRow[]) ?? []
  const items: QuoteWithLinks[] = rows.map((row) => ({
    ...row,
    vehicle: isUsa ? link.vehicle : (row.vehicle ?? null),
    lead:
      row.lead?.id && row.lead?.full_name
        ? { id: row.lead.id, full_name: row.lead.full_name }
        : null,
  }))

  return { items, total: count ?? 0 }
}

/**
 * Las cotizaciones de un vehículo de subasta. Es `fetchQuotesByLink` con la
 * forma que ya usaban `relations-tab` (logística) y el drawer de vehículos, y
 * con su contrato de siempre: un error de lectura es una página vacía, no una
 * excepción.
 */
export async function fetchVehicleQuotes({
  vehicle,
  page,
  q,
}: {
  vehicle: Vehicle
  page: number
  q?: string | undefined
}): Promise<VehicleQuotesResult> {
  try {
    return await fetchQuotesByLink({
      link: { column: 'vehicle_id', vehicle },
      page,
      q,
    })
  } catch {
    return { items: [], total: 0 }
  }
}
