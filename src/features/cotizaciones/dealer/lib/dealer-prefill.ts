import type {
  ExchangeMode,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'
import {
  DEALER_CONTAINERS,
  isDealerContainer,
  storedDealerPolicyManual,
  storedDealerPriceCondition,
  storedDealerVehicleType,
  type DealerPairInputs,
} from '@/features/cotizaciones/dealer/lib/build-quote-dealer'
import {
  isVehicleType,
  storedTableValueInput,
  USA_CHILE_ZEROED_FIELDS,
  vehicleTypeRules,
} from '@/features/cotizaciones/lib/vehicle-type'
import type { DealerPairForEdit } from '@/features/cotizaciones/dealer/lib/dealer-pair-edit'
import type { DealerPrefill } from '@/features/cotizaciones/dealer/types'
import { isDealerPriceCondition } from '@/features/catalogo/lib/dealer-prices'

/**
 * «Cotizar de nuevo» y Editar de una Compra dealer USA, de punta a punta por
 * `URLSearchParams`: `buildDealerPrefillParams` (cotización → URL),
 * `dealerPrefillFromParams` (URL → estado del cotizador) y
 * `buildDealerEditPrefill` (los dos juntos, para la pantalla de editar).
 *
 * Viajan los MONTOS tal cual se guardaron —incluidas las constantes de la póliza
 * que congeló el snapshot—, no los de hoy: sin ellos recotizar daría otro total
 * sin avisar, que es justo lo que el snapshot existe para impedir. El tipo de
 * vehículo (`vehicle_type`, el de USA) y la póliza manual viajan como marca; el
 * `kind` no existe (es siempre preventa) y tampoco `invoice_*`.
 *
 * El vínculo con una ficha del catálogo dealer (`dealer_vehicle_id`) viaja en las dos
 * direcciones: recotizar y editar lo conservan, y el «Cotizar» de una ficha lo manda
 * con título, precio y tipo (montar nunca los aplica: los lee tal cual). Con el
 * vínculo viaja la condición del precio (nuevo / usado, D5): la guardada en el
 * snapshot, o la que eligió el «Cotizar» de la ficha. Nunca se recalcula de la ficha.
 *
 * El tipo de una dealer anterior a él se deduce de su export (`storedDealerVehicleType`).
 * Una USA → Chile guardó en 0 el valor tabla, el factor DP, GA/IVA/ICE y la póliza
 * (no se cobran): esos NO viajan, así que al recotizarla o reabrirla toman la
 * fórmula de la propia cotización y, pasada a otro tipo, sale cotizada completa.
 * Mientras siga en USA → Chile el motor los vuelve a poner en 0: mismos montos.
 * El valor tabla sí vuelve, de `constants_snapshot.table_value_input`: la columna
 * quedó en 0 pero el asesor lo cargó, y pasada a otro tipo los impuestos salen sobre él.
 *
 * El cotizador de alta es siempre una PAREJA 20/40 pies (docs/dealer-pareja.md §3),
 * así que el transporte y el export viajan POR CONTENEDOR (`transport_20/40`,
 * `hybrid_export_20/40`) y el destino elegido en la tabla de tarifas, también:
 * - sobre una pareja (con su hermana a mano) viajan los dos lados;
 * - sobre una suelta viaja el suyo, y el otro contenedor toma el de la fórmula;
 * - desde el drawer de un lead no viaja ninguno: sólo título y cliente.
 * El contenedor de una suelta NO viaja: lo fija `buildDealerEditPrefill` sólo al
 * editarla, y recotizarla crea una pareja.
 */

/** Los campos numéricos del motor que viajan con el mismo nombre en la URL
 * (lo compartido por la pareja: el transporte y el export van por contenedor). */
const NUMERIC_FIELDS = [
  'dealer_price',
  'table_value',
  'fees_percent',
  'transfer_percent',
  'crane',
  'commission',
  'documentation',
  'blue_dollar',
  'official_dollar',
  'gasoline_dp_factor',
  'sure_percent',
  'flete',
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
] as const satisfies readonly (keyof DealerPairInputs)[]

type NumericField = (typeof NUMERIC_FIELDS)[number]

/** De las constantes de la póliza, las que el snapshot guarda con el mismo
 * nombre que el campo del motor. */
const SNAPSHOT_FIELDS: readonly NumericField[] = [
  'gasoline_dp_factor',
  'sure_percent',
  'flete',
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
]

/** Lo que USA → Chile guarda en 0 (`effectiveDealerInputs`): no se lleva al recotizar.
 * La lista es la misma que la de USA (`USA_CHILE_ZEROED_FIELDS`) más el valor tabla,
 * que acá se llama `table_value` y vuelve de `constants_snapshot.table_value_input`. */
const ZEROED_BY_USA_CHILE: ReadonlySet<NumericField> = new Set<NumericField>([
  'table_value',
  ...USA_CHILE_ZEROED_FIELDS,
])

const DEALER_VEHICLE_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function finiteNumber(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined
}

/** Lo que se necesita de la OTRA mitad de la pareja para recotizarla entera. */
export type DealerPrefillSibling = Pick<
  QuoteWithLinks,
  'dealer_container' | 'transport' | 'hybrid_export_cost'
>

export function buildDealerPrefillParams(
  quote: QuoteWithLinks,
  resolvedExchangeMode: ExchangeMode,
  sibling: DealerPrefillSibling | null = null,
): URLSearchParams {
  const snap = (quote.constants_snapshot ?? {}) as Record<string, unknown>
  const params = new URLSearchParams({
    source: 'dealer',
    exchange_mode: resolvedExchangeMode,
    show_bob: String(quote.show_bob),
  })

  const fromColumns: Record<
    Extract<
      NumericField,
      | 'dealer_price'
      | 'table_value'
      | 'fees_percent'
      | 'transfer_percent'
      | 'crane'
      | 'commission'
      | 'documentation'
      | 'blue_dollar'
      | 'official_dollar'
    >,
    number
  > = {
    dealer_price: quote.auction,
    table_value: quote.fob_or_msrp,
    fees_percent: quote.fees_percent,
    transfer_percent: quote.transfer_percent,
    crane: quote.crane,
    commission: quote.commission,
    documentation: quote.documentation,
    blue_dollar: quote.blue_dollar,
    official_dollar: quote.official_dollar,
  }
  const vehicleType = storedDealerVehicleType(quote)
  const usaChile = vehicleTypeRules(vehicleType).isUsaChile
  params.set('vehicle_type', vehicleType)
  for (const [k, v] of Object.entries(fromColumns)) {
    if (usaChile && ZEROED_BY_USA_CHILE.has(k as NumericField)) {
      continue
    }
    params.set(k, String(v))
  }
  for (const k of SNAPSHOT_FIELDS) {
    const v = finiteNumber(snap[k])
    if (v !== undefined && !(usaChile && ZEROED_BY_USA_CHILE.has(k))) {
      params.set(k, String(v))
    }
  }

  // El valor tabla que cargó el asesor: la columna de una USA → Chile quedó en 0 y
  // vive en el snapshot. Una guardada antes de la clave no lo trae: valor tabla 0.
  const tableValueInput = storedTableValueInput(snap)
  if (usaChile && tableValueInput !== undefined) {
    params.set('table_value', String(tableValueInput))
  }

  // Lo que cambia con el contenedor: el de esta fila y, si se la tiene a mano, el
  // de su hermana. Sin hermana, el otro lado queda fuera y toma el de la fórmula.
  const hybrid = vehicleTypeRules(vehicleType).hasHybridExport
  for (const c of DEALER_CONTAINERS) {
    const side = [quote, sibling].find((q) => q?.dealer_container === c)
    if (!side) {
      continue
    }
    params.set(`transport_${c}`, String(side.transport))
    if (hybrid) {
      params.set(`hybrid_export_${c}`, String(side.hybrid_export_cost))
    }
  }
  if (quote.dealer_destination) {
    params.set('destination', quote.dealer_destination)
  }

  // La póliza manual no es una constante: sólo viaja si el snapshot la marca.
  const manual = finiteNumber(snap['nationalization_usd'])
  if (storedDealerPolicyManual(quote) && manual !== undefined) {
    params.set('policy_manual_usd', String(manual))
  }

  if (quote.title) {
    params.set('title', quote.title)
  }
  // El vínculo viaja aunque la ficha esté archivada: es el asesor quien decide
  // si desvincula (docs/catalogo-dealer.md §4.4).
  if (quote.dealer_vehicle_id) {
    params.set('dealer_vehicle_id', quote.dealer_vehicle_id)
    const condition = storedDealerPriceCondition(quote)
    if (condition) {
      params.set('dealer_price_condition', condition)
    }
  }
  if (quote.lead) {
    params.set('lead_id', quote.lead.id)
    params.set('lead_name', quote.lead.full_name)
  }
  return params
}

/** URL → prefill del cotizador. Lo que no viene o no es un número queda fuera,
 * y el cotizador usa el default de la fórmula publicada. */
export function dealerPrefillFromParams(
  get: (key: string) => string | undefined,
): DealerPrefill {
  const num = (k: string): number | undefined => {
    const raw = get(k)
    if (raw == null || raw.trim() === '') {
      return undefined
    }
    return finiteNumber(Number(raw))
  }

  const inputs: Partial<DealerPairInputs> = {}
  for (const k of NUMERIC_FIELDS) {
    const v = num(k)
    if (v !== undefined) {
      inputs[k] = v
    }
  }
  const [transport20, transport40] = [num('transport_20'), num('transport_40')]
  if (transport20 !== undefined) {
    inputs.transport_20 = transport20
  }
  if (transport40 !== undefined) {
    inputs.transport_40 = transport40
  }
  // El tipo de vehículo manda sobre el export (`resolveDealerPairInputs`): sólo
  // Híbrido / Eléctrico lleva las celdas, y con el valor de una sola el cotizador
  // deja la otra en su default. Una URL anterior al tipo trae `hybrid_export_removed`
  // (apaga las dos celdas → Auto Gasolina) o el valor del export (→ Híbrido):
  // sin `vehicle_type`, el tipo se deduce de eso.
  const vehicleType = get('vehicle_type')
  if (isVehicleType(vehicleType)) {
    inputs.vehicle_type = vehicleType
  }
  if (get('hybrid_export_removed') === 'true') {
    inputs.hybrid_export_20 = null
    inputs.hybrid_export_40 = null
  } else {
    const [hybrid20, hybrid40] = [
      num('hybrid_export_20'),
      num('hybrid_export_40'),
    ]
    if (hybrid20 !== undefined) {
      inputs.hybrid_export_20 = hybrid20
    }
    if (hybrid40 !== undefined) {
      inputs.hybrid_export_40 = hybrid40
    }
  }
  const manual = num('policy_manual_usd')
  if (manual !== undefined) {
    inputs.policy_manual_usd = manual
  }

  const leadId = get('lead_id')
  const leadName = get('lead_name')
  const dealerVehicleId = get('dealer_vehicle_id')
  const linked =
    dealerVehicleId != null && DEALER_VEHICLE_ID_RE.test(dealerVehicleId)
  const priceCondition = get('dealer_price_condition')
  return {
    ...(get('title') ? { title: get('title') as string } : {}),
    // Sólo un uuid: cualquier otra cosa no puede ser una ficha (y mandarla a la
    // base daría `22P02`, no el «Vehículo no disponible» que el asesor entiende).
    ...(linked ? { dealer_vehicle_id: dealerVehicleId } : {}),
    // La condición sólo existe con una ficha: dice cuál de sus precios se usó.
    ...(linked && isDealerPriceCondition(priceCondition)
      ? { dealer_price_condition: priceCondition }
      : {}),
    lead: leadId && leadName ? { id: leadId, name: leadName } : null,
    ...(Object.keys(inputs).length ? { inputs } : {}),
    ...(get('destination')
      ? { destination: get('destination') as string }
      : {}),
  }
}

/**
 * El prefill de la pantalla de editar: «Cotizar de nuevo» sobre la misma fila,
 * más lo que sólo existe al editar. Sobre una PAREJA lleva sus dos lados (el de
 * la hermana sale de `pair`, la lectura de las dos filas de `/editar`) y el
 * `dealer_pair_id` con el `updated_at` que se leyó. Sin `pair` es una dealer
 * SUELTA: lleva su contenedor y el cotizador la abre con su selector.
 */
export function buildDealerEditPrefill(
  quote: QuoteWithLinks,
  exchangeMode: ExchangeMode,
  pair: DealerPairForEdit | null = null,
): DealerPrefill {
  const other = DEALER_CONTAINERS.find((c) => c !== quote.dealer_container)
  const sibling = pair && other ? pair.rows[other] : null
  const params = buildDealerPrefillParams(quote, exchangeMode, sibling)
  const base = dealerPrefillFromParams((k) => params.get(k) ?? undefined)
  if (pair) {
    return { ...base, pair: { id: pair.pairId, updatedAt: pair.updatedAt } }
  }
  return {
    ...base,
    container: isDealerContainer(quote.dealer_container)
      ? quote.dealer_container
      : 20,
  }
}
