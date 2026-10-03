'use server'

import { revalidatePath } from 'next/cache'
import { conflictFlag } from '@/lib/db-conflict'
import { createClient } from '@/lib/supabase/server'
import { isPartCurrency } from '../lib/money'
import {
  resolveForSave,
  validateLineInputs,
  type LineSaveInput,
} from '../quote/lib/quote-lines'
import {
  parseQuoteSnapshot,
  type QuoteSnapshot,
} from '../quote/lib/quote-snapshot'
import {
  denyUnlessCanAcceptPartQuote,
  denyUnlessCanQuoteParts,
} from '../queries/parts-permissions'
import type { QuoteActionResult } from '../types'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Supabase = Awaited<ReturnType<typeof createClient>>

function refresh(projectId?: string) {
  revalidatePath('/repuestos')
  revalidatePath('/repuestos/proyectos/[id]', 'page')
  revalidatePath('/cotizaciones-repuestos/[id]', 'page')
  if (projectId) {
    revalidatePath(`/repuestos/proyectos/${projectId}`)
  }
}

/** Las columnas de una línea lista para escribir: lo tecleado + lo que calcula el motor. */
function lineRow(
  snapshot: QuoteSnapshot,
  line: LineSaveInput,
  position: number,
) {
  return {
    position,
    block: line.block,
    description: line.description.trim(),
    part_type_id: line.partTypeId,
    ...resolveForSave(snapshot, line),
  }
}

/**
 * Crea una cotización con sus líneas. La **única puerta de alta** es `create_part_quote`,
 * que arma el `config_snapshot` en la base con la configuración vigente; después se lee
 * esa foto y **cada línea se calcula con ella** (`resolveForSave`): el total que se guarda
 * es el del motor sobre la foto de la cotización, no el que mostraba la pantalla.
 *
 * Si las líneas no entran, la cotización recién creada se borra (es un borrador, la RLS
 * lo permite) para no dejar una vacía. «Falta configurar…» llega tal cual desde la base.
 */
export async function createPartQuoteWithLines(input: {
  projectId: string
  currency: string
  /** La bodega de EEUU de origen (una empresa de Contactos); `null` = sin elegir. */
  warehouseId: string | null
  lines: LineSaveInput[]
}): Promise<QuoteActionResult> {
  const denied = await denyUnlessCanQuoteParts()
  if (denied) {
    return { error: denied }
  }
  if (
    !UUID_RE.test(input.projectId) ||
    !isPartCurrency(input.currency) ||
    (input.warehouseId != null && !UUID_RE.test(input.warehouseId))
  ) {
    return { error: 'La cotización no es válida. Recargá la página.' }
  }
  if (input.lines.length === 0) {
    return { error: 'Agregá al menos un repuesto a la cotización.' }
  }
  const invalid = validateLineInputs(input.lines)
  if (invalid) {
    return { error: invalid }
  }

  const supabase = await createClient()
  const { data: id, error } = await supabase.rpc('create_part_quote', {
    p_project_id: input.projectId,
    p_currency: input.currency,
  })
  if (error || !id) {
    return { error: error?.message ?? 'No se pudo crear la cotización.' }
  }

  const rolledBack = async (message: string): Promise<QuoteActionResult> => {
    await supabase.from('part_quotes').delete().eq('id', id)
    return { error: message }
  }

  const { data: quote, error: readError } = await supabase
    .from('part_quotes')
    .select('config_snapshot')
    .eq('id', id)
    .single()
  if (readError || !quote) {
    return rolledBack(readError?.message ?? 'No se pudo leer la cotización.')
  }
  const snapshot = parseQuoteSnapshot(quote.config_snapshot)

  // La bodega no entra por create_part_quote (no cambia de firma): se guarda justo
  // después, y un trigger de la base rechaza una empresa que no es compartida.
  if (input.warehouseId != null) {
    const { error: warehouseError } = await supabase
      .from('part_quotes')
      .update({ warehouse_company_id: input.warehouseId })
      .eq('id', id)
    if (warehouseError) {
      return rolledBack(warehouseError.message)
    }
  }

  const { error: insertError } = await supabase.from('part_quote_lines').insert(
    input.lines.map((line, position) => ({
      quote_id: id,
      ...lineRow(snapshot, line, position),
    })),
  )
  if (insertError) {
    return rolledBack(insertError.message)
  }

  refresh(input.projectId)
  return { ok: true, id }
}

/**
 * Guarda las líneas de un borrador: las que traen `id` se actualizan, las nuevas se
 * insertan y las que ya no están se borran. El total de cada una lo vuelve a calcular el
 * motor con **la foto guardada de la cotización**. Gana la última: no hay versión de la
 * cotización que comparar (las escrituras son por la RLS, sin RPC), así que dos personas
 * que guardan el mismo borrador a la vez se pisan; quien perdió lo ve al recargar.
 *
 * Una cotización aceptada no se toca: la RLS lo impide y acá se avisa antes, con la
 * misma frase que la RPC de aceptar.
 */
export async function savePartQuoteLines(input: {
  quoteId: string
  /** La bodega de EEUU de origen (una empresa de Contactos); `null` = sin elegir. */
  warehouseId: string | null
  lines: LineSaveInput[]
}): Promise<QuoteActionResult> {
  const denied = await denyUnlessCanQuoteParts()
  if (denied) {
    return { error: denied }
  }
  if (
    !UUID_RE.test(input.quoteId) ||
    (input.warehouseId != null && !UUID_RE.test(input.warehouseId))
  ) {
    return { error: 'La cotización no es válida. Recargá la página.' }
  }
  if (input.lines.length === 0) {
    return { error: 'Agregá al menos un repuesto a la cotización.' }
  }
  const invalid = validateLineInputs(input.lines)
  if (invalid) {
    return { error: invalid }
  }

  const supabase = await createClient()
  const { data: quote } = await supabase
    .from('part_quotes')
    .select('project_id, status, warehouse_company_id, config_snapshot')
    .eq('id', input.quoteId)
    .maybeSingle()
  if (!quote) {
    return { error: 'La cotización ya no existe. Recargá la página.' }
  }
  if (quote.status !== 'draft') {
    return {
      error:
        quote.status === 'accepted'
          ? 'La cotización ya fue aceptada: sus repuestos ya están en el proyecto.'
          : 'La cotización está descartada: no se puede editar.',
      conflict: quote.status === 'accepted',
    }
  }
  const snapshot = parseQuoteSnapshot(quote.config_snapshot)

  // La bodega primero: si la base la rechaza (empresa que no es compartida), no se
  // escribe ninguna línea. Sin cambio no se toca la fila.
  if (input.warehouseId !== quote.warehouse_company_id) {
    const { error: warehouseError } = await supabase
      .from('part_quotes')
      .update({ warehouse_company_id: input.warehouseId })
      .eq('id', input.quoteId)
    if (warehouseError) {
      return { error: warehouseError.message }
    }
  }

  const { data: existing } = await supabase
    .from('part_quote_lines')
    .select('id')
    .eq('quote_id', input.quoteId)
  const existingIds = new Set((existing ?? []).map((l) => l.id))
  const keptIds = new Set<string>()
  for (const line of input.lines) {
    if (line.id != null) {
      if (!existingIds.has(line.id)) {
        return {
          error:
            'Una línea ya no está en la cotización (otra persona la borró). Recargá la página.',
        }
      }
      keptIds.add(line.id)
    }
  }

  const written = await writeLines(
    supabase,
    input,
    snapshot,
    existingIds,
    keptIds,
  )
  if (written.error != null) {
    return { error: written.error }
  }

  refresh(quote.project_id)
  return { ok: true, id: input.quoteId, lineIds: written.lineIds }
}

/**
 * Inserta las nuevas, actualiza las existentes y borra las que sobran; el primer error
 * corta. Devuelve el id de cada línea en el orden en que llegaron (las nuevas, con el id
 * que les dio la base): la pantalla los necesita para no volver a insertarlas al guardar
 * de nuevo.
 */
async function writeLines(
  supabase: Supabase,
  input: { quoteId: string; lines: LineSaveInput[] },
  snapshot: QuoteSnapshot,
  existingIds: ReadonlySet<string>,
  keptIds: ReadonlySet<string>,
): Promise<
  { error: string; lineIds?: never } | { error?: never; lineIds: string[] }
> {
  const fresh = input.lines.flatMap((line, position) =>
    line.id == null
      ? [{ quote_id: input.quoteId, ...lineRow(snapshot, line, position) }]
      : [],
  )
  let createdIds: string[] = []
  if (fresh.length > 0) {
    const { data, error } = await supabase
      .from('part_quote_lines')
      .insert(fresh)
      .select('id')
    if (error) {
      return { error: error.message }
    }
    createdIds = (data ?? []).map((r) => r.id)
    if (createdIds.length !== fresh.length) {
      return { error: 'No se pudieron guardar todas las líneas. Recargá.' }
    }
  }
  for (const [position, line] of input.lines.entries()) {
    if (line.id == null) {
      continue
    }
    const { error } = await supabase
      .from('part_quote_lines')
      .update(lineRow(snapshot, line, position))
      .eq('id', line.id)
      .eq('quote_id', input.quoteId)
    if (error) {
      return { error: error.message }
    }
  }
  const gone = [...existingIds].filter((id) => !keptIds.has(id))
  if (gone.length > 0) {
    const { error } = await supabase
      .from('part_quote_lines')
      .delete()
      .eq('quote_id', input.quoteId)
      .in('id', gone)
    if (error) {
      return { error: error.message }
    }
  }
  let next = 0
  return {
    lineIds: input.lines.map((line) => line.id ?? createdIds[next++] ?? ''),
  }
}

/** Borra un borrador (y sus líneas, en cascada). Una aceptada no se borra: ya creó repuestos. */
export async function deletePartQuoteDraft(
  quoteId: string,
): Promise<QuoteActionResult> {
  const denied = await denyUnlessCanQuoteParts()
  if (denied) {
    return { error: denied }
  }
  if (!UUID_RE.test(quoteId)) {
    return { error: 'La cotización no es válida. Recargá la página.' }
  }
  const supabase = await createClient()
  const { data: quote } = await supabase
    .from('part_quotes')
    .select('project_id')
    .eq('id', quoteId)
    .maybeSingle()
  const { data, error } = await supabase
    .from('part_quotes')
    .delete()
    .eq('id', quoteId)
    .eq('status', 'draft')
    .select('id')
  if (error) {
    return { error: error.message }
  }
  if (!data || data.length === 0) {
    return {
      error:
        'No se borró: la cotización ya no existe o ya fue aceptada (una aceptada no se borra).',
    }
  }
  refresh(quote?.project_id)
  return { ok: true }
}

/**
 * Acepta una cotización: `accept_part_quote` crea un repuesto por línea en la fase
 * inicial, con su precio y la moneda de la cotización, todo en una transacción. Es
 * idempotente: la segunda vez da **PT409** con un mensaje legible («La cotización ya fue
 * aceptada…») y no crea nada; llega marcado con `conflict` (`conflictFlag`, no leyendo la
 * redacción). Con más de una fase inicial activa hay que elegir cuál (`stateId`).
 */
export async function acceptPartQuoteAction(input: {
  quoteId: string
  stateId: string | null
}): Promise<QuoteActionResult> {
  const denied = await denyUnlessCanAcceptPartQuote()
  if (denied) {
    return { error: denied }
  }
  if (
    !UUID_RE.test(input.quoteId) ||
    (input.stateId != null && !UUID_RE.test(input.stateId))
  ) {
    return { error: 'La cotización no es válida. Recargá la página.' }
  }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('accept_part_quote', {
    p_quote_id: input.quoteId,
    ...(input.stateId ? { p_state_id: input.stateId } : {}),
  })
  if (error) {
    return { error: error.message, ...conflictFlag(error) }
  }

  const result = (data ?? {}) as { project_id?: unknown; item_ids?: unknown }
  const projectId =
    typeof result.project_id === 'string' ? result.project_id : undefined
  const itemIds = Array.isArray(result.item_ids)
    ? result.item_ids.filter((x): x is string => typeof x === 'string')
    : []
  refresh(projectId)
  return {
    ok: true,
    itemIds,
    ...(projectId ? { projectId } : {}),
  }
}
