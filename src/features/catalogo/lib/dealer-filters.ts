/**
 * Los filtros de ficha de la lista dealer (`/vehiculos?origen=dealer`): lo que
 * `search_dealer_vehicles` filtra en el servidor desde `20261105138000`
 * (docs/catalogo-dealer.md D6). Puro: sin I/O ni React.
 */

/** «Con precio nuevo» / «Con precio usado»: el `p_price_condition` de la RPC. */
export type DealerPriceCondition = 'new' | 'used'

export const DEALER_PRICE_CONDITIONS: readonly DealerPriceCondition[] = [
  'new',
  'used',
]

export function isDealerPriceCondition(
  value: unknown,
): value is DealerPriceCondition {
  return value === 'new' || value === 'used'
}

export interface DealerPriceFilter {
  min: number | null
  max: number | null
  condition: DealerPriceCondition | null
}

/**
 * Contra qué precio se compara el rango, y qué pide «con precio» (el espejo de
 * las dos condiciones de precio de la RPC; la sonda de `sql-parity` corre los
 * mismos casos contra la base y los compara con esto):
 *
 * - **Sin condición**, el rango se cumple si **cualquiera** de los dos precios
 *   cae adentro: «hay una forma de comprarlo en ese rango».
 * - **Con `new`**, la ficha tiene que tener precio nuevo y el rango mira sólo
 *   ése; **con `used`**, lo mismo con el usado.
 * - Los bordes entran. Una ficha sin precio nunca entra en un rango.
 */
export function dealerPriceMatches(
  prices: { newUsd: number | null; usedUsd: number | null },
  filter: DealerPriceFilter,
): boolean {
  const { min, max, condition } = filter
  if (condition === 'new' && prices.newUsd == null) {
    return false
  }
  if (condition === 'used' && prices.usedUsd == null) {
    return false
  }
  if (min == null && max == null) {
    return true
  }
  const candidates =
    condition === 'new'
      ? [prices.newUsd]
      : condition === 'used'
        ? [prices.usedUsd]
        : [prices.newUsd, prices.usedUsd]
  return candidates.some(
    (p) => p != null && (min == null || p >= min) && (max == null || p <= max),
  )
}
