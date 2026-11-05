import type {
  ExchangeMode,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'
import {
  snapNum,
  snapStr,
} from '@/features/cotizaciones/list/components/quote-item/utils'
import { CHINA_CONSTANT_KEYS } from '@/features/cotizaciones/china/lib/build-quote-china'
import {
  buildDealerPrefillParams,
  type DealerPrefillSibling,
} from '@/features/cotizaciones/dealer/lib/dealer-prefill'
import {
  isVehicleType,
  storedTableValueInput,
  USA_CHILE_ZEROED_FIELDS,
  vehicleTypeRules,
} from '@/features/cotizaciones/lib/vehicle-type'
import { isImportSource } from '@/lib/import-source'

/**
 * Construye los parámetros de "Cotizar de nuevo" para una cotización USA a
 * partir de la cotización y su `constants_snapshot`.
 *
 * Una USA → Chile guardó en 0 lo que el tipo apaga (`USA_CHILE_ZEROED_FIELDS`):
 * eso NO viaja, así que el cotizador toma la fórmula de la propia cotización (al
 * editar) o la publicada (al recotizar) y, pasada a otro tipo, sale cotizada
 * completa. El valor tabla vuelve de `constants_snapshot.table_value_input`
 * (la columna quedó en 0); una guardada antes de que existiera esa clave
 * reabre con valor tabla 0.
 */
export function buildUsaPrefillParams(
  /**
   * `participation_guarantee_percent` es opcional porque vive en `QuoteDetail`
   * y no en `QuoteWithLinks`: las superficies de `vehiculos` no lo traen. Los
   * dos llamadores de hoy (drawer y ficha de lead) sí lo tienen, y cuando falta
   * el wizard cae en el default global.
   */
  quote: QuoteWithLinks & { participation_guarantee_percent?: number },
  resolvedExchangeMode: ExchangeMode,
): URLSearchParams {
  const snap = quote.constants_snapshot
  const storedType = snapStr(snap, 'vehicle_type')
  const usaChile = vehicleTypeRules(
    isVehicleType(storedType) ? storedType : null,
  ).isUsaChile
  const zeroed: ReadonlySet<string> = usaChile
    ? new Set(USA_CHILE_ZEROED_FIELDS)
    : new Set()

  const prefillParams = new URLSearchParams({
    auction: String(quote.auction),
    fob_or_msrp: String(
      usaChile ? (storedTableValueInput(snap) ?? 0) : quote.fob_or_msrp,
    ),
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
    show_participation_guarantee: String(quote.show_participation_guarantee),
  })
  // `kind` e `invoice_*` NO viajan a propósito: estos params alimentan
  // «Cotizar de nuevo», que crea una cotización NUEVA. Heredar ahí el estado
  // `final` y el número de factura duplicaría un documento fiscal en dos
  // cotizaciones distintas (y el CHECK `quotes_final_requires_vehicle`
  // rechazaría una final recién nacida sin vehículo). El editor los recibe
  // por props, que es donde sí corresponden.
  if (quote.participation_guarantee_percent != null) {
    prefillParams.set(
      'participation_guarantee_percent',
      String(quote.participation_guarantee_percent),
    )
  }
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
    if (zeroed.has(k)) {
      return []
    }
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
  // El MSRP (base de la póliza) sólo viaja si el snapshot lo trae, o sea si
  // difiere de la compra. Sin la clave el prefill lo deja igual a la compra.
  // `snapNum` devuelve 0 para las ausentes, por eso la presencia se mira aparte.
  if (typeof (cs as Record<string, unknown> | null)?.['msrp'] === 'number') {
    setNum('msrp', 'msrp')
  }
  setNum('transport', 'transport')
  setNum('blue_dollar', 'tc_paralelo')
  setNum('official_dollar', 'tc_oficial')

  // Las constantes congeladas al crear la cotización. Sin ellas el wizard cae
  // en `defaultChinaInputs(settings)` —los valores globales de HOY— y recotizar
  // una cotización vieja da otro total sin avisar, que es justo lo que el
  // snapshot existe para impedir.
  const used = (cs as Record<string, unknown> | null)?.['constants_used']
  if (used && typeof used === 'object') {
    for (const [field, snapKey] of Object.entries(CHINA_CONSTANT_KEYS)) {
      const v = (used as Record<string, unknown>)[snapKey]
      if (typeof v === 'number' && !isNaN(v)) {
        chinaParams.set(field, String(v))
      }
    }
  }

  // La póliza manual no es una constante: se emite sólo si el snapshot lleva la
  // marca. Sin ella (póliza por fórmula, o cotización vieja) no viaja nada y
  // recotizar da lo mismo que hoy.
  const csRecord = cs as Record<string, unknown> | null
  const manualPolicy = csRecord?.['policy_usd']
  if (
    csRecord?.['policy_manual'] === true &&
    typeof manualPolicy === 'number' &&
    Number.isFinite(manualPolicy)
  ) {
    chinaParams.set('policy_manual_usd', String(manualPolicy))
  }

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

/**
 * Construye los parámetros de "Cotizar de nuevo" para una cotización de
 * OFICINA. Lee columnas planas: este origen no tiene snapshot (ver
 * `build-quote-office.ts`), así que tampoco hay constantes que recuperar.
 *
 * Igual que los otros dos, NO emite `kind` ni `invoice_*` — ver el comentario
 * en `buildUsaPrefillParams`.
 */
export function buildOfficePrefillParams(
  quote: QuoteWithLinks,
  resolvedExchangeMode: ExchangeMode,
): URLSearchParams {
  const officeParams = new URLSearchParams({
    source: 'office',
    exchange_mode: resolvedExchangeMode,
    show_bob: String(quote.show_bob),
    agreed_price_usd: String(quote.fob_or_msrp),
    discount_usd: String(quote.discount_usd ?? 0),
    blue_dollar: String(quote.blue_dollar),
    official_dollar: String(quote.official_dollar),
  })

  const titleForPrefill = quote.title ?? quote.vehicle?.name
  if (titleForPrefill) {
    officeParams.set('title', titleForPrefill)
  }
  if (quote.office_vehicle_id) {
    officeParams.set('office_vehicle_id', quote.office_vehicle_id)
  }
  if (quote.lead) {
    officeParams.set('lead_id', quote.lead.id)
    officeParams.set('lead_name', quote.lead.full_name)
  }
  return officeParams
}

/**
 * Los params de «Cotizar de nuevo» según el origen, con un `switch` exhaustivo
 * en vez de los ternarios que caían en USA.
 */
export function prefillParamsForQuote(
  quote: QuoteWithLinks & { participation_guarantee_percent?: number },
  resolvedExchangeMode: ExchangeMode,
  /** Sólo Compra dealer USA: la otra mitad de la pareja 20/40 (si el llamador la
   * tiene), para que «Cotizar de nuevo» lleve los dos transportes y el export. */
  pairSibling: DealerPrefillSibling | null = null,
): URLSearchParams {
  const source = isImportSource(quote.import_source)
    ? quote.import_source
    : 'usa'
  switch (source) {
    case 'china':
      return buildChinaPrefillParams(quote, resolvedExchangeMode)
    case 'office':
      return buildOfficePrefillParams(quote, resolvedExchangeMode)
    case 'usa':
      return buildUsaPrefillParams(quote, resolvedExchangeMode)
    case 'dealer':
      return buildDealerPrefillParams(quote, resolvedExchangeMode, pairSibling)
  }
}
