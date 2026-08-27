import { withReturnTo } from '@/lib/return-to'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'
import type { OfficeVehicleCard } from '@/features/catalogo/types'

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
