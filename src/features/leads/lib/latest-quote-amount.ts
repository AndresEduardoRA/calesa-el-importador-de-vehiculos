/**
 * El monto de la tarjeta de un lead: el de su cotización más reciente (docs/dealer-pareja.md §6.6).
 *
 * «Más reciente» es por `created_at`, no la suma ni el mayor monto. Una pareja dealer 20/40 nace en un solo INSERT:
 * sus dos filas empatan en `created_at` y, sin desempate, saldría cualquiera de las dos. El desempate es el mismo
 * que el orden de los listados (`applyQuoteListOrder`): el contenedor ascendente con NULL al final (la de 20 pies
 * primero) y por último el `id` descendente, para que dos cotizaciones empatadas den siempre la misma respuesta.
 * Se resuelve acá y no se confía en el orden con que llegan las filas: la regla es esta función y tiene test.
 */
export interface LeadQuoteAmountRow {
  id: string
  /** Nullable en el schema; sólo llegan filas que matchearon `.in('lead_id', …)`. */
  lead_id: string | null
  created_at: string
  computed_total_usd_blue: number | null
  dealer_container: number | null
}

/** `< 0` si `a` es más reciente que `b` (sale primero). */
export function compareLatestQuote(
  a: LeadQuoteAmountRow,
  b: LeadQuoteAmountRow,
): number {
  const byTime = Date.parse(b.created_at) - Date.parse(a.created_at)
  if (byTime !== 0) {
    return byTime
  }
  // Mismo instante (Date pierde los microsegundos): el texto exacto desempata a favor del mayor.
  if (a.created_at !== b.created_at) {
    return a.created_at < b.created_at ? 1 : -1
  }
  const containerA = a.dealer_container ?? Number.POSITIVE_INFINITY
  const containerB = b.dealer_container ?? Number.POSITIVE_INFINITY
  if (containerA !== containerB) {
    return containerA < containerB ? -1 : 1
  }
  if (a.id === b.id) {
    return 0
  }
  return a.id < b.id ? 1 : -1
}

/**
 * Lead → monto en USD paralelo de su cotización más reciente. La más reciente sin monto se trata como sin monto,
 * no como 0: el lead no entra al Map y la tarjeta omite la línea.
 */
export function latestQuoteAmountByLead(
  rows: readonly LeadQuoteAmountRow[],
): Map<string, number> {
  const latest = new Map<string, LeadQuoteAmountRow>()
  for (const row of rows) {
    if (row.lead_id == null) {
      continue
    }
    const current = latest.get(row.lead_id)
    if (!current || compareLatestQuote(row, current) < 0) {
      latest.set(row.lead_id, row)
    }
  }
  const amounts = new Map<string, number>()
  for (const [leadId, row] of latest) {
    if (row.computed_total_usd_blue != null) {
      amounts.set(leadId, row.computed_total_usd_blue)
    }
  }
  return amounts
}
