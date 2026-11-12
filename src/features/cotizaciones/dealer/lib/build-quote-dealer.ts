import type { Json, TablesInsert } from '@/types/database'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import type {
  DealerFormulaParams,
  QuoteRates,
} from '@/features/configuracion/lib/quote-formula'
import {
  computeQuote,
  type QuoteComputed,
  type QuoteInputs,
} from '@/features/cotizaciones/usa/lib/build-quote-usa'
import {
  roundCardLine,
  sumCardLines,
} from '@/features/cotizaciones/lib/card-lines'
import {
  DEALER_PAIR_PER_CONTAINER_COLUMNS,
  DEALER_PAIR_WRITTEN_SHARED_COLUMNS,
} from '@/features/cotizaciones/dealer/lib/dealer-pair-columns'
import {
  isVehicleType,
  TABLE_VALUE_INPUT_KEY,
  tableValueInputToStore,
  vehicleTypeRules,
} from '@/features/cotizaciones/lib/vehicle-type'
import type { VehicleType } from '@/features/cotizaciones/usa/types'
import {
  isDealerPriceCondition,
  type DealerPriceCondition,
} from '@/features/catalogo/lib/dealer-prices'

/**
 * Motor de la Compra dealer USA (`import_source = 'dealer'`): un vehículo que
 * se compra directo a un dealer en EE. UU. (hoja COTIZACIÓN del Excel oficial,
 * filas 80-111). Sin vehículo vinculado y sólo preventa.
 *
 * Todo va al tipo de cambio PARALELO menos la nacionalización (la póliza), que
 * va al OFICIAL — igual que el Excel:
 *
 *   fee             = precio × fee%
 *   transferencia   = (precio + fee) × transferencia%
 *   lado EE. UU.    = precio + fee + transferencia + grúa + transporte
 *                     + export híbrido + comisión + documentación
 *   nacionalización = póliza manual ?? impuestos + despacho (motor USA sobre el
 *                     valor tabla)
 *   total Bs        = lado EE. UU. × TCP + nacionalización × TCO
 *   total USD       = suma de las líneas tal como las muestra la tarjeta
 *
 * Cada línea se redondea a dólar entero con la regla única de `card-lines.ts`
 * (la misma de la tarjeta) y el total las suma: lo que se ve suma lo que se
 * muestra. Los Bs salen de esas mismas líneas redondeadas.
 *
 * El tipo de vehículo (`vehicle_type`) decide qué entra, con la misma regla que
 * USA (`toQuoteInputs`) pero aplicada ACÁ, en `effectiveDealerInputs`: la
 * pantalla, las columnas, el snapshot, la tarjeta, Compartir, la tasación y la
 * action —que recalcula— leen todas el mismo motor y no pueden divergir.
 *
 * Las columnas guardan la misma lectura que USA: `computed_total_usd` es la
 * suma nominal (la lectura «oficial»), `computed_total_usd_blue` el total
 * expresado en paralelo y `computed_total_bob` los bolivianos. Así la card, el
 * drawer y los cuatro modos de cambio leen una dealer igual que una USA.
 */

export type DealerContainer = 20 | 40

export const DEALER_CONTAINERS = [
  20, 40,
] as const satisfies readonly DealerContainer[]

export function isDealerContainer(value: unknown): value is DealerContainer {
  return value === 20 || value === 40
}

/** Los inputs del motor. Lo que es «por vehículo» arranca en 0; el resto sale
 * de la fórmula publicada de dealer (o de la versión de la cotización). */
export interface DealerInputs {
  container: DealerContainer
  /**
   * El tipo de vehículo, el mismo de USA (`constants_snapshot.vehicle_type`, sin
   * columna). Decide documentación, export híbrido, tabla DP, póliza e impuestos
   * (`cotizaciones/lib/vehicle-type.ts`). Es un dato de la PAREJA, no del contenedor.
   */
  vehicle_type: VehicleType
  /** Precio del dealer (USD). Se guarda en `quotes.auction`. */
  dealer_price: number
  /** Valor tabla (USD), la base de la póliza. Vacío (0) → el precio del dealer,
   * la misma regla que USA con la subasta. Se guarda en `quotes.fob_or_msrp`. */
  table_value: number
  fees_percent: number
  transfer_percent: number
  crane: number
  transport: number
  /** `null` = sin export: el vehículo no es híbrido ni eléctrico (`vehicle_type !== 'hybrid'`). */
  hybrid_export_cost: number | null
  commission: number
  documentation: number
  blue_dollar: number
  official_dollar: number
  // Póliza (motor USA)
  gasoline_dp_factor: number
  sure_percent: number
  flete: number
  gto_pto: number
  gto_garage: number
  utility: number
  ga_percent: number
  iva_percent: number
  ice_percent: number
  policy_garage_invoice: number
  policy_agencia: number
  policy_gas_and_sao: number
  policy_sales_invoice: number
  policy_storage: number
  /** Póliza manual (USD): reemplaza a la fórmula tal cual. `null` = fórmula. */
  policy_manual_usd: number | null
}

/**
 * Los inputs de la PAREJA 20/40 pies (docs/dealer-pareja.md §3.1): todo lo de
 * `DealerInputs` menos lo que cambia con el contenedor, que lleva una celda por
 * contenedor. El export híbrido es un solo switch para la pareja (§5): los dos
 * `null` = apagado en las dos; los dos con valor = prendido, cada celda
 * editable por separado. `dealerInputsOf` baja la pareja al motor de un
 * contenedor.
 */
export interface DealerPairInputs extends Omit<
  DealerInputs,
  'container' | 'transport' | 'hybrid_export_cost'
> {
  transport_20: number
  transport_40: number
  hybrid_export_20: number | null
  hybrid_export_40: number | null
}

export interface DealerComputed {
  fees: number
  transfer: number
  /** El export híbrido que entra a la suma: 0 si se quitó. */
  hybrid_export: number
  /** Todo lo que se paga al paralelo, en USD: la suma de sus líneas redondeadas. */
  usa_side_usd: number
  /** La póliza por fórmula (motor USA). Se calcula siempre, aunque la manual
   * mande: la celda la muestra al volver a la fórmula. */
  poliza: QuoteComputed
  /** Lo que entra al total al oficial: la manual si la hay, si no la fórmula. */
  nationalization_usd: number
  policy_manual: boolean
  total_bob: number
  /** Total expresado en dólar paralelo, a dólar entero. */
  total_usd_blue: number
  /** Suma nominal: las líneas redondeadas del lado EE. UU. + la nacionalización. */
  total_usd: number
  constants_snapshot: Record<string, number | boolean | string>
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** Transporte y export híbrido por vehículo según el contenedor. */
export function dealerContainerDefaults(
  p: DealerFormulaParams,
  container: DealerContainer,
): { transport: number; hybrid_export_cost: number } {
  return container === 20
    ? {
        transport: p.quote_dealer_transport_20,
        hybrid_export_cost: p.quote_dealer_hybrid_export_20,
      }
    : {
        transport: p.quote_dealer_transport_40,
        hybrid_export_cost: p.quote_dealer_hybrid_export_40,
      }
}

/** Valores por defecto del cotizador para ese contenedor. */
export function defaultDealerInputs(
  p: DealerFormulaParams,
  rates: QuoteRates,
  container: DealerContainer = 20,
): DealerInputs {
  return {
    container,
    // El motor de UN contenedor arranca con el export puesto: lo usan la vista
    // previa de la fórmula, la grilla de /configuracion y `verify:formulas`, que
    // lo suman. El cotizador (`defaultDealerPairInputs`) arranca en Auto Gasolina.
    vehicle_type: 'hybrid',
    dealer_price: 0,
    table_value: 0,
    fees_percent: p.quote_dealer_fees_percent,
    transfer_percent: p.quote_transfer_percent,
    crane: p.quote_dealer_crane,
    ...dealerContainerDefaults(p, container),
    commission: p.quote_dealer_commission,
    documentation: p.quote_dealer_documentation,
    blue_dollar: rates.blue_dollar,
    official_dollar: rates.official_dollar,
    gasoline_dp_factor: p.quote_gasoline_dp_factor,
    sure_percent: p.quote_sure_percent,
    flete: p.quote_flete,
    gto_pto: p.quote_gto_pto,
    gto_garage: p.quote_gto_garage,
    utility: p.quote_utility,
    ga_percent: p.quote_ga_percent,
    iva_percent: p.quote_iva_percent,
    ice_percent: p.quote_ice_percent,
    policy_garage_invoice: p.quote_policy_garage_invoice,
    policy_agencia: p.quote_policy_agencia,
    policy_gas_and_sao: p.quote_policy_gas_and_sao,
    policy_sales_invoice: p.quote_policy_sales_invoice,
    policy_storage: p.quote_policy_storage,
    policy_manual_usd: null,
  }
}

/**
 * Valores por defecto del cotizador de la pareja: lo compartido sale de la
 * fórmula, el transporte de cada contenedor es el suyo y el tipo de vehículo
 * arranca en Auto Gasolina, sin export híbrido (sólo suma con Híbrido /
 * Eléctrico, o si lo trae el prefill).
 */
export function defaultDealerPairInputs(
  p: DealerFormulaParams,
  rates: QuoteRates,
): DealerPairInputs {
  const {
    container: _container,
    transport: _transport,
    hybrid_export_cost: _hybrid,
    ...shared
  } = defaultDealerInputs(p, rates, 20)
  return {
    ...shared,
    vehicle_type: 'auto',
    transport_20: p.quote_dealer_transport_20,
    transport_40: p.quote_dealer_transport_40,
    hybrid_export_20: null,
    hybrid_export_40: null,
  }
}

/**
 * El tipo de una dealer ANTERIOR al tipo de vehículo, deducido de lo único que
 * entonces lo decía: el export híbrido. Con export → Híbrido / Eléctrico; sin él
 * (`hybrid_export_removed`) → Auto Gasolina. Nunca deduce Moto ni USA → Chile:
 * una cotización vieja conserva su documentación, su tabla DP y su póliza tal
 * cual, así que abrirla y guardarla sin tocar nada no mueve ningún monto.
 */
export function deduceDealerVehicleType(exportPresent: boolean): VehicleType {
  return exportPresent ? 'hybrid' : 'auto'
}

/**
 * Los defaults de la pareja con lo que trae el prefill (recotizar o editar) por
 * encima. El tipo de vehículo manda sobre el export: con Híbrido / Eléctrico las
 * dos celdas tienen valor (el del prefill, o el default de su contenedor si
 * falta); con cualquier otro tipo, las dos son `null`. Sin tipo en el prefill (una
 * URL o una cotización anteriores al tipo) se deduce del export con
 * `deduceDealerVehicleType`. Lo que el prefill no trae usa el default de la fórmula.
 */
export function resolveDealerPairInputs(
  p: DealerFormulaParams,
  rates: QuoteRates,
  prefill: Partial<DealerPairInputs> | undefined,
): DealerPairInputs {
  const h20 = prefill?.hybrid_export_20 ?? null
  const h40 = prefill?.hybrid_export_40 ?? null
  const vehicleType =
    prefill?.vehicle_type ??
    deduceDealerVehicleType(h20 !== null || h40 !== null)
  const hybrid = vehicleType === 'hybrid'
  return {
    ...defaultDealerPairInputs(p, rates),
    ...prefill,
    vehicle_type: vehicleType,
    hybrid_export_20: hybrid ? (h20 ?? p.quote_dealer_hybrid_export_20) : null,
    hybrid_export_40: hybrid ? (h40 ?? p.quote_dealer_hybrid_export_40) : null,
  }
}

/** La pareja vista como el motor de UN contenedor (las celdas de ese contenedor
 * pasan a `transport` y `hybrid_export_cost`). */
export function dealerInputsOf(
  pair: DealerPairInputs,
  container: DealerContainer,
): DealerInputs {
  const {
    transport_20,
    transport_40,
    hybrid_export_20,
    hybrid_export_40,
    ...shared
  } = pair
  return {
    ...shared,
    container,
    transport: container === 20 ? transport_20 : transport_40,
    hybrid_export_cost: container === 20 ? hybrid_export_20 : hybrid_export_40,
  }
}

/**
 * Los inputs del motor USA para calcular SÓLO la póliza: el lado EE. UU. en 0
 * (lo arma este motor, con sus propias reglas) y el valor tabla como FOB. Es el
 * mismo papel que `toPolizaInputs` de China, escrito acá para no tocar China.
 */
function toPolizaInputs(i: DealerInputs): QuoteInputs {
  return {
    auction: 0,
    crane: 0,
    transport: 0,
    fob_or_msrp: i.table_value > 0 ? i.table_value : i.dealer_price,
    hybrid_export_cost: 0,
    commission: 0,
    documentation: 0,
    blue_dollar: i.blue_dollar,
    official_dollar: i.official_dollar,
    fees_percent: 0,
    transfer_percent: 0,
    gasoline_dp_factor: i.gasoline_dp_factor,
    sure_percent: i.sure_percent,
    flete: i.flete,
    gto_pto: i.gto_pto,
    gto_garage: i.gto_garage,
    utility: i.utility,
    ga_percent: i.ga_percent,
    iva_percent: i.iva_percent,
    ice_percent: i.ice_percent,
    policy_garage_invoice: i.policy_garage_invoice,
    policy_agencia: i.policy_agencia,
    policy_gas_and_sao: i.policy_gas_and_sao,
    policy_sales_invoice: i.policy_sales_invoice,
    policy_storage: i.policy_storage,
    participation_guarantee_percent: 0,
  }
}

/**
 * Lo que el tipo de vehículo deja entrar al cálculo (la regla de `toQuoteInputs`
 * de USA, aplicada acá en el motor):
 *
 * - la documentación sólo cuenta en Auto Gasolina e Híbrido / Eléctrico;
 * - el export híbrido sólo en Híbrido / Eléctrico (los demás quedan sin export,
 *   `null`: es lo que marca `hybrid_export_removed` en el snapshot);
 * - USA → Chile no nacionaliza: valor tabla, factor DP, GA/IVA/ICE y los cinco
 *   rubros de la póliza en 0, y la póliza manual no manda. Igual que en USA, el
 *   CIF no vale 0 (flete y gastos fijos siguen), pero no genera ningún impuesto.
 *
 * Idempotente: aplicarla dos veces da lo mismo, así que `computeDealerQuote` y
 * `dealerQuoteRow` pueden llamarla cada uno sin coordinarse.
 */
export function effectiveDealerInputs(i: DealerInputs): DealerInputs {
  const rules = vehicleTypeRules(i.vehicle_type)
  return {
    ...i,
    documentation: rules.hasDocumentation ? i.documentation : 0,
    hybrid_export_cost: rules.hasHybridExport ? i.hybrid_export_cost : null,
    ...(rules.isUsaChile
      ? {
          table_value: 0,
          gasoline_dp_factor: 0,
          ga_percent: 0,
          iva_percent: 0,
          ice_percent: 0,
          policy_garage_invoice: 0,
          policy_agencia: 0,
          policy_gas_and_sao: 0,
          policy_sales_invoice: 0,
          policy_storage: 0,
          policy_manual_usd: null,
        }
      : {}),
  }
}

export function computeDealerQuote(input: DealerInputs): DealerComputed {
  const i = effectiveDealerInputs(input)
  const poliza = computeQuote(toPolizaInputs(i))

  const fees = i.dealer_price * i.fees_percent
  const transfer = (i.dealer_price + fees) * i.transfer_percent
  const hybridExport = i.hybrid_export_cost ?? 0

  // Lado EE. UU. = suma de las líneas tal como las muestra la tarjeta: cada una
  // a dólar entero (`card-lines.ts`), sobre el valor a centavos que recibe el
  // card-context (fees y transferencia a `round2`).
  const usaSide = sumCardLines([
    i.dealer_price,
    round2(fees),
    round2(transfer),
    i.crane,
    i.transport,
    hybridExport,
    i.commission,
    i.documentation,
  ])

  // La manual reemplaza a la fórmula tal cual. `?? null` también cubre a un
  // cliente que no mande el campo.
  const manual = i.policy_manual_usd ?? null
  const policyManual = manual !== null
  const nationalization =
    manual ?? round2(poliza.computed_tax_total + poliza.computed_policy)
  // La nacionalización es UNA fila de la tarjeta: se redondea una vez.
  const nationalizationLine = roundCardLine(nationalization)

  const totalBobExact =
    usaSide * i.blue_dollar + nationalizationLine * i.official_dollar
  const totalUsdBlue =
    i.blue_dollar > 0 ? Math.round(totalBobExact / i.blue_dollar) : 0

  // Las constantes que congela el motor USA, menos la cuenta especial (no
  // existe en una compra dealer).
  const {
    special_usa_account: _special,
    special_usa_account_enabled: _specialEnabled,
    ...polizaConstants
  } = poliza.constants_snapshot

  // Con USA → Chile `table_value` va en 0 (`effectiveDealerInputs`) y el motor no
  // lo usa; el que cargó el asesor se guarda aparte para no perderlo. `input` es
  // el de entrada, `i` el que dejó pasar el tipo.
  const tableValueInput = tableValueInputToStore(
    input.vehicle_type,
    input.table_value,
  )

  return {
    fees: round2(fees),
    transfer: round2(transfer),
    hybrid_export: hybridExport,
    usa_side_usd: usaSide,
    poliza,
    nationalization_usd: nationalization,
    policy_manual: policyManual,
    total_bob: round2(totalBobExact),
    total_usd_blue: totalUsdBlue,
    total_usd: usaSide + nationalizationLine,
    constants_snapshot: {
      ...polizaConstants,
      vehicle_type: i.vehicle_type,
      ...(tableValueInput !== undefined
        ? { [TABLE_VALUE_INPUT_KEY]: tableValueInput }
        : {}),
      nationalization_usd: nationalization,
      ...(policyManual ? { policy_manual: true } : {}),
      ...(i.hybrid_export_cost === null ? { hybrid_export_removed: true } : {}),
    },
  }
}

/** La clave del snapshot con la condición del precio de la ficha (D5). */
export const DEALER_PRICE_CONDITION_KEY = 'dealer_price_condition'

/** Vínculos y presentación de la cotización. No hay `kind`: una compra dealer
 * es siempre preventa. Ni vehículo de inventario: no tiene ancla (sólo puede
 * vincular una ficha del catálogo dealer, `dealer_vehicle_id`, o ninguna: el
 * título libre de siempre). */
export interface DealerLinks {
  lead_id?: string | null
  title?: string | null
  dealer_vehicle_id?: string | null
  /**
   * Qué precio de la ficha vinculada se usó (nuevo / usado, D5). Va a
   * `constants_snapshot.dealer_price_condition` —columna compartida de la pareja,
   * así que las dos versiones la llevan igual— y sólo con `dealer_vehicle_id`.
   */
  dealer_price_condition?: DealerPriceCondition | null
  exchange_mode?: ExchangeMode | null
  show_bob?: boolean
  formula_version_id?: string | null
}

/**
 * La fila de `public.quotes` de una compra dealer. Insert y update comparten
 * esta única función, igual que Oficina y China.
 *
 * A diferencia de Oficina, la lista es LARGA a propósito: una compra dealer
 * reusa las columnas de USA con el mismo concepto (`auction` = precio del
 * dealer, `fob_or_msrp` = valor tabla, fees, transferencia, grúa, transporte,
 * export híbrido, comisión, documentación), así que tiene que escribir cada
 * una —sus defaults son valores de subasta— y dejar en 0 la garantía de
 * participación, que en una compra dealer no existe. Con póliza manual, las
 * columnas de impuestos quedan en `NULL`: nadie tiene que sumar impuestos que
 * no se cobraron.
 */
export function dealerQuoteRow(
  input: DealerInputs,
  c: DealerComputed,
  links: DealerLinks = {},
): Omit<TablesInsert<'quotes'>, 'created_by'> {
  // Lo que el tipo deja entrar: lo mismo que ya midió `computeDealerQuote`.
  const i = effectiveDealerInputs(input)
  const fromFormula = !c.policy_manual
  const dealerVehicleId = links.dealer_vehicle_id ?? null
  // La condición dice qué precio de la ficha se usó: sin ficha no hay cuál (D5).
  const priceCondition =
    dealerVehicleId != null &&
    isDealerPriceCondition(links.dealer_price_condition)
      ? links.dealer_price_condition
      : null
  return {
    import_source: 'dealer',
    kind: 'preliminary',
    dealer_container: i.container,
    vehicle_id: null,
    catalog_vehicle_id: null,
    office_vehicle_id: null,
    dealer_vehicle_id: dealerVehicleId,
    lead_id: links.lead_id ?? null,
    title: links.title ?? null,
    exchange_mode: links.exchange_mode ?? null,
    show_bob: links.show_bob ?? false,
    formula_version_id: links.formula_version_id ?? null,
    auction: i.dealer_price,
    fob_or_msrp: i.table_value,
    fees_percent: i.fees_percent,
    transfer_percent: i.transfer_percent,
    crane: i.crane,
    transport: i.transport,
    hybrid_export_cost: c.hybrid_export,
    commission: i.commission,
    documentation: i.documentation,
    blue_dollar: i.blue_dollar,
    official_dollar: i.official_dollar,
    computed_fees: c.fees,
    computed_transfer_usa: c.transfer,
    computed_cif: fromFormula ? c.poliza.computed_cif : null,
    computed_tax_ga: fromFormula ? c.poliza.computed_tax_ga : null,
    computed_tax_iva: fromFormula ? c.poliza.computed_tax_iva : null,
    computed_tax_ice: fromFormula ? c.poliza.computed_tax_ice : null,
    computed_tax_total: fromFormula ? c.poliza.computed_tax_total : null,
    computed_policy: fromFormula ? c.poliza.computed_policy : null,
    computed_total_usd: c.total_usd,
    computed_total_bob: c.total_bob,
    computed_total_usd_blue: c.total_usd_blue,
    participation_guarantee: 0,
    participation_guarantee_percent: 0,
    show_participation_guarantee: false,
    special_usa_account_enabled: false,
    special_usa_account: null,
    constants_snapshot: (priceCondition
      ? {
          ...c.constants_snapshot,
          [DEALER_PRICE_CONDITION_KEY]: priceCondition,
        }
      : c.constants_snapshot) as unknown as Json,
    china_snapshot: null,
    discount_usd: null,
    invoice_number: null,
    invoice_url: null,
    invoice_amount_usd: null,
    invoice_date: null,
  }
}

const isNonNegative = (n: unknown): boolean =>
  typeof n === 'number' && Number.isFinite(n) && n >= 0

/**
 * Lo que el servidor rechaza antes de recalcular. Devuelve el mensaje, o
 * `null` si se puede guardar. El cliente usa la misma función para habilitar
 * «Guardar».
 */
export function dealerQuoteError(
  i: DealerInputs,
  links: DealerLinks,
): string | null {
  if ((links.title ?? '').trim() === '') {
    return 'Elegí un vehículo del catálogo o escribí un título.'
  }
  if (
    links.dealer_price_condition != null &&
    !isDealerPriceCondition(links.dealer_price_condition)
  ) {
    return 'La condición del precio tiene que ser nuevo o usado.'
  }
  if (!isDealerContainer(i.container)) {
    return 'El contenedor tiene que ser de 20 o de 40 pies.'
  }
  if (!isVehicleType(i.vehicle_type)) {
    return 'El tipo de vehículo no es válido.'
  }
  if (!isNonNegative(i.dealer_price) || i.dealer_price === 0) {
    return 'Falta el precio del dealer.'
  }
  if (
    !(i.blue_dollar > 0 && Number.isFinite(i.blue_dollar)) ||
    !(i.official_dollar > 0 && Number.isFinite(i.official_dollar))
  ) {
    return 'Los dos tipos de cambio tienen que ser mayores que 0.'
  }
  const amounts = [
    i.table_value,
    i.fees_percent,
    i.transfer_percent,
    i.crane,
    i.transport,
    i.commission,
    i.documentation,
    i.gasoline_dp_factor,
    i.sure_percent,
    i.flete,
    i.gto_pto,
    i.gto_garage,
    i.utility,
    i.ga_percent,
    i.iva_percent,
    i.ice_percent,
    i.policy_garage_invoice,
    i.policy_agencia,
    i.policy_gas_and_sao,
    i.policy_sales_invoice,
    i.policy_storage,
  ]
  if (!amounts.every(isNonNegative)) {
    return 'Los montos y porcentajes tienen que ser números mayores o iguales a 0.'
  }
  if (i.hybrid_export_cost !== null && !isNonNegative(i.hybrid_export_cost)) {
    return 'El export híbrido tiene que ser un número mayor o igual a 0.'
  }
  if (i.policy_manual_usd != null && !isNonNegative(i.policy_manual_usd)) {
    return 'La póliza manual debe ser un número mayor o igual a 0.'
  }
  return null
}

/** Largo máximo del nombre del destino guardado (`dealer_destination`, §4). */
export const DEALER_DESTINATION_MAX_LENGTH = 120

/** El destino tal como se guarda: sin espacios sobrantes, y `null` si queda vacío. */
export function normalizeDealerDestination(
  destination: string | null | undefined,
): string | null {
  const t = (destination ?? '').trim()
  return t === '' ? null : t
}

/**
 * Lo que el servidor rechaza de una pareja antes de recalcular: la validación de
 * `dealerQuoteError` sobre cada contenedor, que el switch de export híbrido sea
 * uno solo (dos filas con snapshots distintos morirían en el commit con `23514`,
 * sin un mensaje que alguien entienda) y el largo del destino. `null` = se puede
 * guardar. El cliente usa la misma función para avisar sin ida y vuelta.
 */
export function dealerPairError(
  pair: DealerPairInputs,
  links: DealerLinks,
  destination: string | null,
): string | null {
  if ((pair.hybrid_export_20 === null) !== (pair.hybrid_export_40 === null)) {
    return 'El export híbrido es uno solo para la pareja: va en las dos versiones o en ninguna.'
  }
  for (const container of DEALER_CONTAINERS) {
    const invalid = dealerQuoteError(dealerInputsOf(pair, container), links)
    if (invalid) {
      return invalid
    }
  }
  if (
    destination !== null &&
    destination.length > DEALER_DESTINATION_MAX_LENGTH
  ) {
    return `El destino no puede pasar de ${DEALER_DESTINATION_MAX_LENGTH} caracteres.`
  }
  return null
}

/** Una fila de la pareja, sin `created_by` ni la plantilla: los fija la action. */
export type DealerPairRow = Omit<TablesInsert<'quotes'>, 'created_by'>

/**
 * Las dos filas de `public.quotes` de una pareja: cada una es `dealerQuoteRow`
 * de su contenedor (con su transporte, su export y los totales que salen de
 * ellos) más `dealer_pair_id` y `dealer_destination`, iguales en las dos. Lo
 * compartido sale igual en las dos porque el motor no lee el contenedor (§0,
 * hecho 3); lo prueba el test. `pairId` lo genera la action una vez.
 */
export function dealerPairRows(
  pair: DealerPairInputs,
  links: DealerLinks,
  { pairId, destination }: { pairId: string; destination: string | null },
): Record<DealerContainer, DealerPairRow> {
  const rowOf = (container: DealerContainer): DealerPairRow => {
    const inputs = dealerInputsOf(pair, container)
    return {
      ...dealerQuoteRow(inputs, computeDealerQuote(inputs), links),
      dealer_pair_id: pairId,
      dealer_destination: destination,
    }
  }
  return { 20: rowOf(20), 40: rowOf(40) }
}

/** Los argumentos jsonb de `update_dealer_quote_pair` (§3.3). */
export interface DealerPairUpdateArgs {
  /** Las columnas compartidas, iguales en las dos filas. */
  shared: Record<string, Json>
  /** `{"20": {…}, "40": {…}}`: transporte, export y los tres totales. */
  perContainer: Record<'20' | '40', Record<string, Json>>
}

/**
 * Los dos jsonb del RPC, armados con las listas de `dealer-pair-columns.ts` (no
 * copiadas: el RPC valida con `22023` que lleguen EXACTAMENTE esas claves). Una
 * columna sin valor viaja `null`, no ausente: `JSON.stringify` descarta
 * `undefined` y el RPC rechazaría el argumento incompleto. `cardTemplateVersionId`
 * la fija la action, igual que en el alta.
 */
export function dealerPairUpdateArgs(
  rows: Record<DealerContainer, DealerPairRow>,
  { cardTemplateVersionId }: { cardTemplateVersionId: string | null },
): DealerPairUpdateArgs {
  const pick = (
    row: Record<string, unknown>,
    columns: readonly string[],
  ): Record<string, Json> =>
    Object.fromEntries(
      columns.map((c) => [c, (row[c] ?? null) as Json] as const),
    )
  const shared = {
    ...rows[20],
    card_template_version_id: cardTemplateVersionId,
  }
  return {
    shared: pick(shared, DEALER_PAIR_WRITTEN_SHARED_COLUMNS),
    perContainer: {
      '20': pick(rows[20], DEALER_PAIR_PER_CONTAINER_COLUMNS),
      '40': pick(rows[40], DEALER_PAIR_PER_CONTAINER_COLUMNS),
    },
  }
}

/**
 * La nacionalización de una compra dealer ya guardada: la del snapshot (manual
 * o por fórmula). Si una fila no la trajera, impuestos + despacho — con póliza
 * manual esas columnas son NULL, por eso el snapshot manda.
 */
export function storedDealerNationalization(row: {
  constants_snapshot: unknown
  computed_tax_total: number | null
  computed_policy: number | null
}): number {
  const snap = row.constants_snapshot as Record<string, unknown> | null
  const stored = snap?.['nationalization_usd']
  return typeof stored === 'number'
    ? stored
    : (row.computed_tax_total ?? 0) + (row.computed_policy ?? 0)
}

/** `true` si la nacionalización guardada fue fijada a mano. */
export function storedDealerPolicyManual(row: {
  constants_snapshot: unknown
}): boolean {
  const snap = row.constants_snapshot as Record<string, unknown> | null
  return snap?.['policy_manual'] === true
}

/** `true` si la compra dealer guardada tiene el export híbrido quitado (el
 * vehículo no es híbrido ni eléctrico). */
export function storedDealerHybridRemoved(row: {
  constants_snapshot: unknown
}): boolean {
  const snap = row.constants_snapshot as Record<string, unknown> | null
  return snap?.['hybrid_export_removed'] === true
}

/**
 * Qué precio de la ficha se usó en una compra dealer ya guardada (nuevo / usado,
 * D5), o `null`: una cotización sin ficha, con una ficha sin precio o anterior a
 * los dos precios. Nunca se recalcula de la ficha: es lo que se guardó.
 */
export function storedDealerPriceCondition(row: {
  constants_snapshot: unknown
}): DealerPriceCondition | null {
  const snap = row.constants_snapshot as Record<string, unknown> | null
  const stored = snap?.[DEALER_PRICE_CONDITION_KEY]
  return isDealerPriceCondition(stored) ? stored : null
}

/**
 * El tipo de vehículo de una compra dealer ya guardada: el del snapshot si es
 * uno de los cuatro; si no (una cotización anterior al tipo, o un snapshot
 * nulo), el que deduce `deduceDealerVehicleType` del export que tenía.
 */
export function storedDealerVehicleType(row: {
  constants_snapshot: unknown
}): VehicleType {
  const snap = row.constants_snapshot as Record<string, unknown> | null
  const stored = snap?.['vehicle_type']
  return isVehicleType(stored)
    ? stored
    : deduceDealerVehicleType(!storedDealerHybridRemoved(row))
}
