import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { isPartCurrency } from '../lib/money'
import { toCents, fromCents, type QuoteBlock } from '../quote/lib/quote-engine'
import { overrideOf, type DraftLine } from '../quote/lib/quote-lines'
import { parseQuoteSnapshot } from '../quote/lib/quote-snapshot'
import type {
  PartQuoteView,
  ProjectQuotes,
  QuoteStatus,
  QuoteSummary,
} from '../types'

/** Techo de filas que devuelve la API en una sola respuesta (`max_rows`). */
const API_MAX_ROWS = 1000

/** Cuántas cotizaciones lista un proyecto (las más nuevas). */
const LIST_LIMIT = 20

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function statusOf(raw: string): QuoteStatus {
  return raw === 'accepted' || raw === 'cancelled' ? raw : 'draft'
}

function blockOf(raw: string): QuoteBlock {
  return raw === 'local' ? 'local' : 'import'
}

/**
 * Una cotización con su foto y sus líneas, **por la RLS de quien mira** (la lee quien
 * tiene `parts.quote.write` o `parts.cost.read`; con ninguna, `null` y la página hace
 * 404: ni siquiera un total). Si la foto guardada no tiene la forma que arma la base,
 * falla en voz alta: una cotización cuya foto no se entiende no se calcula a ciegas.
 *
 * De cada línea se reconstruye lo que el usuario había **pisado** (`overrideOf`: lo usado
 * que difiere de lo sugerido): el resto lo vuelve a dar el motor sobre la misma foto.
 */
export async function getPartQuote(id: string): Promise<PartQuoteView | null> {
  if (!UUID_RE.test(id)) {
    return null
  }
  const supabase = await createClient()
  const { data: quote, error } = await supabase
    .from('part_quotes')
    .select(
      'id, project_id, currency, status, warehouse_company_id, config_snapshot, created_at, accepted_at',
    )
    .eq('id', id)
    .maybeSingle()
  if (error) {
    throw new Error(`No se pudo leer la cotización: ${error.message}`)
  }
  if (!quote || !isPartCurrency(quote.currency)) {
    return null
  }

  const { data: rows, error: linesError } = await supabase
    .from('part_quote_lines')
    .select(
      'id, position, block, description, part_type_id, cost, logistics_suggested, logistics_used, box_suggested, box_used, part_item_id',
    )
    .eq('quote_id', id)
    .order('position')
    .order('created_at')
    .order('id')
  if (linesError) {
    throw new Error(`No se pudieron leer las líneas: ${linesError.message}`)
  }

  const num = (v: number | string | null) => (v == null ? null : Number(v))
  const lines: DraftLine[] = (rows ?? []).map((r) => ({
    key: r.id,
    id: r.id,
    block: blockOf(r.block),
    description: r.description,
    partTypeId: r.part_type_id,
    cost: Number(r.cost),
    logisticsOverride: overrideOf(
      num(r.logistics_used),
      num(r.logistics_suggested),
    ),
    boxOverride: overrideOf(num(r.box_used), num(r.box_suggested)),
  }))

  return {
    id: quote.id,
    projectId: quote.project_id,
    currency: quote.currency,
    status: statusOf(quote.status),
    createdAt: quote.created_at,
    acceptedAt: quote.accepted_at,
    warehouseId: quote.warehouse_company_id,
    snapshot: parseQuoteSnapshot(quote.config_snapshot),
    lines,
    itemIds: (rows ?? []).flatMap((r) =>
      r.part_item_id ? [r.part_item_id] : [],
    ),
  }
}

/**
 * Las cotizaciones de un proyecto (las 20 más nuevas) con su estado y el total de cada
 * bloque, para la sección «Cotizaciones» del proyecto. Los totales son los **guardados**
 * en las líneas (`total`), no un recálculo.
 *
 * Las líneas se piden **acotadas a los ids de esta página** de cotizaciones (.claude/rules/datos.md,
 * «Acotar una query de seguimiento»), nunca a todas las del proyecto. Sin
 * `parts.quote.write` ni `parts.cost.read` la RLS devuelve vacío.
 */
export async function listProjectQuotes(
  projectId: string,
): Promise<ProjectQuotes> {
  if (!UUID_RE.test(projectId)) {
    return { quotes: [], truncated: false }
  }
  const supabase = await createClient()
  const { data: quotes, error } = await supabase
    .from('part_quotes')
    .select('id, currency, status, created_at, created_by')
    .eq('project_id', projectId)
    .order('created_at', { ascending: false })
    .order('id')
    .limit(LIST_LIMIT)
  if (error) {
    throw new Error(`No se pudieron leer las cotizaciones: ${error.message}`)
  }
  if (!quotes || quotes.length === 0) {
    return { quotes: [], truncated: false }
  }

  const ids = quotes.map((q) => q.id)
  const authorIds = [
    ...new Set(quotes.flatMap((q) => (q.created_by ? [q.created_by] : []))),
  ]
  const [{ data: lines }, { data: profiles }] = await Promise.all([
    supabase
      .from('part_quote_lines')
      .select('quote_id, block, total')
      .in('quote_id', ids)
      .limit(API_MAX_ROWS),
    authorIds.length
      ? supabase.from('profiles').select('id, full_name').in('id', authorIds)
      : Promise.resolve({ data: [] }),
  ])
  const names = new Map((profiles ?? []).map((p) => [p.id, p.full_name]))

  const acc = new Map<
    string,
    {
      importCents: number
      localCents: number
      importLines: number
      localLines: number
      incomplete: number
    }
  >()
  for (const l of lines ?? []) {
    const cur = acc.get(l.quote_id) ?? {
      importCents: 0,
      localCents: 0,
      importLines: 0,
      localLines: 0,
      incomplete: 0,
    }
    const local = blockOf(l.block) === 'local'
    if (local) {
      cur.localLines += 1
    } else {
      cur.importLines += 1
    }
    if (l.total == null) {
      cur.incomplete += 1
    } else if (local) {
      cur.localCents += toCents(Number(l.total))
    } else {
      cur.importCents += toCents(Number(l.total))
    }
    acc.set(l.quote_id, cur)
  }

  const summaries: QuoteSummary[] = quotes.flatMap((q) => {
    if (!isPartCurrency(q.currency)) {
      return []
    }
    const a = acc.get(q.id)
    return [
      {
        id: q.id,
        status: statusOf(q.status),
        currency: q.currency,
        createdAt: q.created_at,
        createdByName: q.created_by ? (names.get(q.created_by) ?? null) : null,
        importLines: a?.importLines ?? 0,
        localLines: a?.localLines ?? 0,
        importTotal: fromCents(a?.importCents ?? 0),
        localTotal: fromCents(a?.localCents ?? 0),
        incomplete: a?.incomplete ?? 0,
      },
    ]
  })

  return {
    quotes: summaries,
    truncated: (lines ?? []).length >= API_MAX_ROWS,
  }
}
