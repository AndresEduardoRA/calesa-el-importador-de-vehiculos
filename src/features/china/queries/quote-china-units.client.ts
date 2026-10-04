import { createClient } from '@/lib/supabase/client'
import { declaredUnits, unitOrdinals } from '../lib/unit-ordinal'
import type { ChinaState, QuoteChinaUnit } from '../types'

export interface QuoteChinaUnitsData {
  /** Cuántas unidades cubre la venta (sin fila anotada, 1). */
  declared: number
  /** Las unidades creadas, con su lugar; vacía sin `china.unit.read` (la RLS no devuelve filas). */
  units: QuoteChinaUnit[]
  /** Las fases iniciales activas (a dónde entran las unidades nuevas); sólo se piden con `canWrite`. */
  initialStates: ChinaState[]
  /** Los nombres de las fases de las unidades listadas. */
  stateNames: Record<string, string>
}

/**
 * Lo que el bloque «Unidades China» del drawer de una cotización necesita, leído en el navegador
 * (el drawer abre sin consultas porque `getQuotesList` ya trae el `QuoteDetail`; mismo patrón que
 * los comprobantes y los adjuntos).
 *
 *  · **Cuántas cubre la venta** (`china_quote_units`): lo lee quien lee la cotización (la política es
 *    un `EXISTS` sobre `quotes`), así que la cantidad llega a su asesor sin ninguna clave de China.
 *  · **Las unidades creadas**: sólo con `china.unit.read`; sin ella la RLS devuelve cero filas y el
 *    bloque dice lo que cubre la venta, sin el «2 de 3».
 *  · **Las fases iniciales**: sólo con `canWrite` (quien crea). Con más de una inicial activa hay que
 *    elegir en cuál entran.
 *
 * Un fallo lanza (no se disfraza de «sin unidades»): el bloque lo muestra como error.
 */
export async function fetchQuoteChinaUnits(
  quoteId: string,
  opts: { canRead: boolean; canWrite: boolean },
): Promise<QuoteChinaUnitsData> {
  const supabase = createClient()

  const [declaredRes, unitsRes, statesRes] = await Promise.all([
    supabase
      .from('china_quote_units')
      .select('units_count')
      .eq('quote_id', quoteId)
      .maybeSingle(),
    opts.canRead
      ? supabase
          .from('china_units')
          .select('id, quote_id, created_at, current_state_id')
          .eq('quote_id', quoteId)
          .order('created_at')
          .order('id')
      : null,
    opts.canRead || opts.canWrite
      ? supabase
          .from('china_unit_states')
          .select(
            'id, name, color, is_initial, is_final, is_active, sort_order',
          )
          .order('sort_order')
          .order('name')
          .order('id')
      : null,
  ])
  if (declaredRes.error) {
    throw new Error(
      `No se pudo leer cuántas unidades cubre la venta: ${declaredRes.error.message}`,
    )
  }
  if (unitsRes?.error) {
    throw new Error(
      `No se pudieron leer las unidades de la venta: ${unitsRes.error.message}`,
    )
  }
  if (statesRes?.error) {
    throw new Error(`No se pudieron leer las fases: ${statesRes.error.message}`)
  }

  const declared = declaredUnits(declaredRes.data?.units_count)
  const rows = unitsRes?.data ?? []
  const ordinals = unitOrdinals(
    rows.map((r) => ({
      id: r.id,
      quoteId: r.quote_id,
      createdAt: r.created_at,
    })),
    new Map([[quoteId, declared]]),
  )
  const units: QuoteChinaUnit[] = rows.flatMap((r) => {
    const ordinal = ordinals.get(r.id)
    return ordinal ? [{ id: r.id, stateId: r.current_state_id, ordinal }] : []
  })

  const states: ChinaState[] = (statesRes?.data ?? []).map((s) => ({
    id: s.id,
    name: s.name,
    color: s.color,
    isInitial: s.is_initial,
    isFinal: s.is_final,
    isActive: s.is_active,
    sortOrder: s.sort_order,
  }))

  return {
    declared,
    units,
    initialStates: opts.canWrite
      ? states.filter((s) => s.isInitial && s.isActive)
      : [],
    stateNames: Object.fromEntries(states.map((s) => [s.id, s.name])),
  }
}
