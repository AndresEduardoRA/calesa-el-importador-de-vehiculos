import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { DEFAULT_CURRENCY, isPartCurrency, sumByCurrency } from '../lib/money'
import { projectKindOf, LOOSE_SALE_LABEL } from '../lib/vehicle-display'
import { canReadPartCosts } from './parts-permissions'
import { getPartStates } from './part-states'
import type { StockData, StockRow } from '../types'

/** Sobrantes por página. */
export const STOCK_PAGE_SIZE = 25

/** Techo de filas que devuelve la API en una sola respuesta (`max_rows`). */
const API_MAX_ROWS = 1000

interface StockItemRow {
  id: string
  description: string
  current_state_id: string
  price: number | string | null
  price_currency: string
  surplus_at: string
  surplus_note: string | null
  project_id: string
  part_projects: {
    id: string
    kind: string
    vehicle_label: string
    client_name: string
    closed_at: string | null
  } | null
}

/**
 * Los sobrantes (`/repuestos/stock`, B8): los repuestos con `surplus_at`, el más
 * reciente primero, con el proyecto del que salen y —**sólo con `parts.cost.read`**—
 * lo que costaron las compras ligadas a cada uno (viajan con él al moverlo).
 *
 * Todo por la RLS de quien mira. Los costos se piden **acotados a los ids de la
 * página** (`.in('item_id', ids)`) y ni siquiera se piden sin la clave: la RLS de
 * `part_purchases` no devolvería nada, pero una columna `linkedCost: null` dice
 * «no se muestran» y no «costaron cero».
 */
export async function getStockData(page: number): Promise<StockData> {
  const supabase = await createClient()
  const [states, canReadCosts] = await Promise.all([
    getPartStates(),
    canReadPartCosts(),
  ])
  const stateById = new Map(states.map((s) => [s.id, s]))

  const from = (page - 1) * STOCK_PAGE_SIZE
  const to = from + STOCK_PAGE_SIZE - 1

  const { data, count, error } = await supabase
    .from('part_items')
    .select(
      'id, description, current_state_id, price, price_currency, surplus_at, surplus_note, project_id, part_projects(id, kind, vehicle_label, client_name, closed_at)',
      { count: 'exact' },
    )
    .not('surplus_at', 'is', null)
    .order('surplus_at', { ascending: false })
    .order('id')
    .range(from, to)
    .returns<StockItemRow[]>()
  if (error) {
    // Una página más allá del final (PGRST103: «?page=99») es una página vacía.
    if (error.code === 'PGRST103') {
      return emptyStock(page, canReadCosts, 0)
    }
    throw new Error(`No se pudo leer el stock: ${error.message}`)
  }
  const items = data ?? []

  const costs = canReadCosts
    ? await readLinkedCosts(
        supabase,
        items.map((i) => i.id),
      )
    : null

  const rows: StockRow[] = items.map((item) => {
    const state = stateById.get(item.current_state_id)
    const project = item.part_projects
    const kind = projectKindOf(project?.kind)
    return {
      itemId: item.id,
      description: item.description,
      surplusAt: item.surplus_at,
      surplusNote: item.surplus_note ?? '',
      stateName: state?.name ?? '—',
      stateColor: state?.color ?? '#6b7280',
      price: item.price == null ? null : Number(item.price),
      priceCurrency: isPartCurrency(item.price_currency)
        ? item.price_currency
        : DEFAULT_CURRENCY,
      projectId: item.project_id,
      projectKind: kind,
      projectLabel:
        kind === 'loose_sale'
          ? LOOSE_SALE_LABEL
          : (project?.vehicle_label ?? '—'),
      clientName: project?.client_name ?? '—',
      projectClosed: project?.closed_at != null,
      linkedCost: costs ? (costs.byItem.get(item.id) ?? {}) : null,
    }
  })

  return {
    rows,
    total: count ?? 0,
    page,
    pageSize: STOCK_PAGE_SIZE,
    costsShown: canReadCosts,
    costsTruncated: costs?.truncated ?? false,
  }
}

function emptyStock(
  page: number,
  costsShown: boolean,
  total: number,
): StockData {
  return {
    rows: [],
    total,
    page,
    pageSize: STOCK_PAGE_SIZE,
    costsShown,
    costsTruncated: false,
  }
}

type Supabase = Awaited<ReturnType<typeof createClient>>

/** Lo que costaron las compras ligadas a cada repuesto de la página, por moneda. */
async function readLinkedCosts(supabase: Supabase, itemIds: string[]) {
  const byItem = new Map<string, ReturnType<typeof sumByCurrency>>()
  if (itemIds.length === 0) {
    return { byItem, truncated: false }
  }
  const { data, error } = await supabase
    .from('part_purchases')
    .select('item_id, total, currency')
    .in('item_id', itemIds)
    .limit(API_MAX_ROWS)
  if (error) {
    throw new Error(
      `No se pudieron leer las compras del stock: ${error.message}`,
    )
  }
  const grouped = new Map<
    string,
    { amount: number | null; currency: 'USD' | 'BOB' }[]
  >()
  for (const row of data ?? []) {
    if (row.item_id == null) {
      continue
    }
    const list = grouped.get(row.item_id) ?? []
    list.push({
      amount: row.total == null ? null : Number(row.total),
      currency: isPartCurrency(row.currency) ? row.currency : DEFAULT_CURRENCY,
    })
    grouped.set(row.item_id, list)
  }
  for (const [itemId, rows] of grouped) {
    byItem.set(itemId, sumByCurrency(rows))
  }
  return { byItem, truncated: (data ?? []).length >= API_MAX_ROWS }
}
