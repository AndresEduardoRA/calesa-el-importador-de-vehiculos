import { withReturnTo } from '@/lib/return-to'
import {
  dealerPriceFor,
  type DealerPriceCondition,
} from '@/features/catalogo/lib/dealer-prices'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'
import type {
  DealerVehicleRow,
  OfficeVehicleCard,
} from '@/features/catalogo/types'

/**
 * Con `returnTo`, el cotizador vuelve al catálogo al guardar; sin él aterriza
 * en el detalle de la cotización. Mismo patrón que
 * `vehiculos/.../lib/list-helpers.ts#newQuoteHref`.
 */
export function chinaQuoteHref(
  v: CatalogVehicleCard,
  returnTo?: string,
): string {
  const params = new URLSearchParams({
    source: 'china',
    catalog_vehicle_id: v.id,
    title: v.description,
  })
  const price = v.purchase_price_china ?? v.fob_usd
  if (price != null) {
    params.set('purchase_china', String(price))
  }
  return withReturnTo(`/cotizaciones/nuevo?${params.toString()}`, returnTo)
}

export function officeQuoteHref(
  v: OfficeVehicleCard,
  returnTo?: string,
): string {
  const params = new URLSearchParams({
    source: 'office',
    office_vehicle_id: v.id,
    title: v.title,
  })
  if (v.price_usd != null) {
    params.set('agreed_price_usd', String(v.price_usd))
  }
  return withReturnTo(`/cotizaciones/nuevo?${params.toString()}`, returnTo)
}

/**
 * «Cotizar» desde una ficha dealer: el cotizador de Compra dealer USA con el
 * título, el precio sugerido y el tipo en la URL (los nombres que ya lee
 * `dealerPrefillFromParams`) más el id de la ficha, que D3 vincula. Montar el
 * cotizador nunca aplica la ficha: sólo lee lo que trae la URL.
 *
 * El precio es el de `dealerPriceFor` (D5): con un solo precio entra ese; con los
 * dos, el de `condition` (la ficha ofrece dos botones, uno por condición); sin
 * precio, ninguno. Con precio viaja también su condición, que la cotización guarda.
 */
export function dealerQuoteHref(
  v: Pick<
    DealerVehicleRow,
    | 'id'
    | 'title'
    | 'vehicle_type'
    | 'dealer_price_new_usd'
    | 'dealer_price_used_usd'
  >,
  returnTo?: string,
  condition?: DealerPriceCondition,
): string {
  const params = new URLSearchParams({
    source: 'dealer',
    dealer_vehicle_id: v.id,
    title: v.title,
    vehicle_type: v.vehicle_type,
  })
  const price = dealerPriceFor(v, condition)
  if (price) {
    params.set('dealer_price', String(price.price))
    params.set('dealer_price_condition', price.condition)
  }
  return withReturnTo(`/cotizaciones/nuevo?${params.toString()}`, returnTo)
}
