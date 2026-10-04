'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { denyUnlessCanWriteChina } from '../queries/china-permissions'
import type { ChinaActionResult } from '../types'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** Tope de una venta: lo que cabe en un contenedor de camiones, no un abuso. */
const MAX_UNITS = 500

/**
 * Anota cuántas unidades cubre una venta China (`set_china_quote_units`, §2.2). **Lo anota quien
 * crea las unidades** (`china.unit.write`): no hace falta ser admin ni dueño. La base impide bajar
 * N por debajo de las unidades ya creadas y exige que la venta sea China, final, activa y sin
 * unidad de Oficina para más de 1; el motivo vuelve tal cual.
 */
export async function setChinaQuoteUnits(
  quoteId: string,
  unitsCount: number,
): Promise<ChinaActionResult> {
  const denied = await denyUnlessCanWriteChina()
  if (denied) {
    return { error: denied }
  }
  if (!UUID_RE.test(quoteId)) {
    return { error: 'La cotización no es válida. Recargá la página.' }
  }
  if (!Number.isInteger(unitsCount) || unitsCount < 1) {
    return { error: 'Una venta cubre al menos 1 unidad.' }
  }
  if (unitsCount > MAX_UNITS) {
    return { error: `Una venta cubre hasta ${MAX_UNITS} unidades.` }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('set_china_quote_units', {
    p_quote_id: quoteId,
    p_units_count: unitsCount,
  })
  if (error) {
    return { error: error.message }
  }

  revalidatePath('/cotizaciones')
  revalidatePath('/china')
  return { ok: true }
}

/**
 * Crea `count` unidades de una venta China (`create_china_units_from_quote`), todas o ninguna. Con
 * lead, el cliente sale de él; **sin lead** hace falta `clientName`, el nombre del cliente que tecleó
 * quien crea (decisión de C3: el cliente es un dato propio de la unidad con vínculo opcional al lead).
 * Con más de una fase inicial activa hace falta `stateId`. La cota (no crear más de las vendidas) y
 * la condición de venta China final las hace cumplir la base; el motivo vuelve tal cual.
 */
export async function createChinaUnits(input: {
  quoteId: string
  count: number
  stateId: string | null
  clientName: string | null
}): Promise<ChinaActionResult> {
  const denied = await denyUnlessCanWriteChina()
  if (denied) {
    return { error: denied }
  }
  if (
    !UUID_RE.test(input.quoteId) ||
    (input.stateId != null && !UUID_RE.test(input.stateId))
  ) {
    return { error: 'La selección no es válida. Recargá la página.' }
  }
  if (!Number.isInteger(input.count) || input.count < 1) {
    return {
      error: 'La cantidad de unidades a crear tiene que ser al menos 1.',
    }
  }
  const clientName = input.clientName?.trim() || null

  const supabase = await createClient()
  const { error } = await supabase.rpc('create_china_units_from_quote', {
    p_quote_id: input.quoteId,
    p_count: input.count,
    ...(input.stateId ? { p_state_id: input.stateId } : {}),
    ...(clientName ? { p_client_name: clientName } : {}),
  })
  if (error) {
    return { error: error.message }
  }

  revalidatePath('/cotizaciones')
  revalidatePath('/china')
  return { ok: true }
}
