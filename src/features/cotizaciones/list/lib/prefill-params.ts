import type { QuoteWithLinks } from '@/features/cotizaciones/types'
import {
  snapNum,
  snapStr,
} from '@/features/cotizaciones/list/components/quote-accordion/utils'

type ExchangeMode = 'official' | 'blue' | 'both'

/**
 * Construye los parámetros de "Cotizar de nuevo" para una cotización USA a
 * partir de la cotización y su `constants_snapshot`.
 */
export function buildUsaPrefillParams(
  quote: QuoteWithLinks,
  resolvedExchangeMode: ExchangeMode,
): URLSearchParams {
  const snap = quote.constants_snapshot

  const prefillParams = new URLSearchParams({
    auction: String(quote.auction),
    fob_or_msrp: String(quote.fob_or_msrp),
    crane: String(quote.crane),
    transport: String(quote.transport),
    commission: String(quote.commission),
    documentation: String(quote.documentation),
    hybrid_export_cost: String(quote.hybrid_export_cost),
    blue_dollar: String(quote.blue_dollar),
    official_dollar: String(quote.official_dollar),
    fees_percent: String(quote.fees_percent),
    transfer_percent: String(quote.transfer_percent),
    special_usa_account_enabled: String(
      quote.special_usa_account_enabled === true,
    ),
    exchange_mode: resolvedExchangeMode,
    show_bob: String(quote.show_bob),
  })
  if (quote.special_usa_account != null) {
    prefillParams.set('special_usa_account', String(quote.special_usa_account))
  }
  const snapFields: Array<[string, string]> = [
    'gasoline_dp_factor',
    'flete',
    'sure_percent',
    'gto_pto',
    'gto_garage',
    'utility',
    'ga_percent',
    'iva_percent',
    'ice_percent',
    'policy_garage_invoice',
    'policy_agencia',
    'policy_gas_and_sao',
    'policy_sales_invoice',
    'policy_storage',
  ].flatMap((k) => {
    const v = snapNum(snap, k)
    return v !== undefined ? [[k, String(v)] as [string, string]] : []
  })
  for (const [k, v] of snapFields) {
    prefillParams.set(k, v)
  }
  const vt = snapStr(snap, 'vehicle_type')
  if (vt) {
    prefillParams.set('vehicle_type', vt)
  }

  const titleForPrefill = quote.title ?? quote.vehicle?.name
  if (titleForPrefill) {
    prefillParams.set('title', titleForPrefill)
  }

  if (quote.vehicle) {
    prefillParams.set('vehicle_id', quote.vehicle.id)
    prefillParams.set('vehicle_name', quote.vehicle.name)
    prefillParams.set('vehicle_lot', quote.vehicle.lot)
    if (quote.vehicle.image_url) {
      prefillParams.set('vehicle_image', quote.vehicle.image_url)
    }
  }
  if (quote.lead) {
    prefillParams.set('lead_id', quote.lead.id)
    prefillParams.set('lead_name', quote.lead.full_name)
  }
  return prefillParams
}

/**
 * Construye los parámetros de "Cotizar de nuevo" para una cotización China
 * (parámetros propios derivados del `china_snapshot`).
 */
export function buildChinaPrefillParams(
  quote: QuoteWithLinks,
  resolvedExchangeMode: ExchangeMode,
): URLSearchParams {
  const cs = quote.china_snapshot

  const chinaParams = new URLSearchParams({
    source: 'china',
    exchange_mode: resolvedExchangeMode,
    show_bob: String(quote.show_bob),
  })
  const setNum = (param: string, key: string) => {
    const v = snapNum(cs, key)
    if (v !== undefined) {
      chinaParams.set(param, String(v))
    }
  }
  setNum('purchase_china', 'purchase_china')
  setNum('transport', 'transport')
  setNum('blue_dollar', 'tc_paralelo')
  setNum('official_dollar', 'tc_oficial')

  const titleForPrefill = quote.title ?? quote.vehicle?.name
  if (titleForPrefill) {
    chinaParams.set('title', titleForPrefill)
  }
  if (quote.catalog_vehicle_id) {
    chinaParams.set('catalog_vehicle_id', quote.catalog_vehicle_id)
  }
  if (quote.lead) {
    chinaParams.set('lead_id', quote.lead.id)
    chinaParams.set('lead_name', quote.lead.full_name)
  }
  return chinaParams
}
