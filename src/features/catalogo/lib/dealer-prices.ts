/**
 * Los dos precios sugeridos de una ficha dealer (docs/catalogo-dealer.md, D5):
 * `dealer_price_new_usd` y `dealer_price_used_usd`, cualquiera puede faltar, con
 * UNA fecha para los dos. Sin I/O: lo usan la ficha (tarjeta, drawer, «Cotizar»)
 * y el cotizador dealer (elegir, el control Nuevo/Usado, lo guardado).
 */

/** Qué precio de la ficha se usó en una cotización. Se guarda en
 * `quotes.constants_snapshot.dealer_price_condition`. */
export type DealerPriceCondition = 'new' | 'used'

/** En el orden en que se muestran: nuevo primero. */
export const DEALER_PRICE_CONDITIONS: readonly DealerPriceCondition[] = [
  'new',
  'used',
]

export const DEALER_PRICE_CONDITION_LABEL: Record<
  DealerPriceCondition,
  string
> = {
  new: 'Nuevo',
  used: 'Usado',
}

export function isDealerPriceCondition(v: unknown): v is DealerPriceCondition {
  return v === 'new' || v === 'used'
}

/** Lo mínimo de una ficha para hablar de sus precios. */
export interface DealerPrices {
  dealer_price_new_usd: number | null
  dealer_price_used_usd: number | null
}

export interface DealerPriceOption {
  condition: DealerPriceCondition
  price: number
}

/** Los precios que la ficha tiene, nuevo primero: ninguno, uno o los dos. */
export function dealerPriceOptions(v: DealerPrices): DealerPriceOption[] {
  const out: DealerPriceOption[] = []
  if (v.dealer_price_new_usd != null) {
    out.push({ condition: 'new', price: v.dealer_price_new_usd })
  }
  if (v.dealer_price_used_usd != null) {
    out.push({ condition: 'used', price: v.dealer_price_used_usd })
  }
  return out
}

/** `true` si el asesor tiene que elegir entre nuevo y usado. */
export function dealerHasBothPrices(v: DealerPrices): boolean {
  return dealerPriceOptions(v).length === 2
}

/**
 * El precio que entra al cotizador:
 *  - sin precios, ninguno;
 *  - con uno, ese (sin preguntar; la condición pedida no importa);
 *  - con los dos, el de la condición pedida, o ninguno si no se pidió: la pantalla
 *    no elige por el asesor.
 */
export function dealerPriceFor(
  v: DealerPrices,
  condition: DealerPriceCondition | null | undefined,
): DealerPriceOption | null {
  const options = dealerPriceOptions(v)
  if (options.length === 0) {
    return null
  }
  if (options.length === 1) {
    return options[0] ?? null
  }
  return options.find((o) => o.condition === condition) ?? null
}
