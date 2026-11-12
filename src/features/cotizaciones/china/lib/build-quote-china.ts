import type { Json, QuoteKind, TablesInsert } from '@/types/database'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import {
  roundCardLine,
  sumCardLines,
} from '@/features/cotizaciones/lib/card-lines'
import {
  computeQuote,
  type QuoteComputed,
  type QuoteInputs,
} from '@/features/cotizaciones/usa/lib/build-quote-usa'
import type {
  ChinaFormulaParams,
  QuoteRates,
} from '@/features/configuracion/lib/quote-formula'

/**
 * Motor de cálculo de cotizaciones China — espejo de `quote.ts`, con deltas.
 *
 * - La **póliza** reutiliza el motor de USA (`computeQuote`) con base = MSRP
 *   (FOB = MSRP × factor DP, seguro, CIF, GA/IVA/ICE, despacho). Es la parte
 *   que se paga al TC oficial.
 * - La **compra** en China es lo que se paga de verdad: base de la
 *   transferencia y, con el resto de componentes, va al TC paralelo. Es el MSRP
 *   mientras no se desvincule (`purchase_china: null`).
 * - El resto de componentes (compra, documentos exportación, transferencia,
 *   grúa, transporte, comisión logística, documentos de ingreso) se pagan al
 *   TC paralelo.
 */

const round = (n: number) => Math.round(n * 100) / 100

// ── Inputs editables (mismos coeficientes que USA + componentes China) ──────
export interface ChinaInputs {
  // Referencia / TC
  /**
   * MSRP: la base de la póliza, siempre (FOB = MSRP × factor DP → CIF →
   * GA/IVA/ICE). Es también la compra mientras `purchase_china` sea `null`.
   */
  fob_or_msrp: number
  /**
   * Compra en China (lo que se paga, al TC paralelo; base de la transferencia).
   * `null` = vinculada al MSRP: la compra vale `fob_or_msrp`. Con valor, mover
   * la compra no mueve la póliza. Ver `chinaPurchase`.
   */
  purchase_china: number | null
  blue_dollar: number // TC paralelo
  official_dollar: number // TC oficial
  gasoline_dp_factor: number

  // Componentes a TC paralelo (default de app_settings, editables)
  export_docs: number
  transfer_percent: number
  crane: number
  transport: number
  deconsolidation: number
  land_transport: number
  logistics_commission: number
  entry_docs: number

  // CIF / impuestos / despacho (config avanzada — para la póliza)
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

  /**
   * Póliza (USD oficiales) fijada a mano. `null` = la calcula la fórmula.
   * Con valor reemplaza a `poliza_usd` y sigue sumando al total al TC oficial;
   * no toca la compra ni ningún otro componente. NO es una constante de
   * fórmula: por eso no está en `CHINA_CONSTANT_KEYS` (docs/DECISIONES.md).
   */
  policy_manual_usd: number | null
}

/**
 * Valores por defecto del wizard China.
 *
 * `p` son los `params` de la versión publicada de **China**, no los de USA y no
 * la fila de `app_settings`. Las 12 claves compartidas (`quote_flete`,
 * `quote_sure_percent`, `quote_gto_*`, `quote_utility`,
 * `quote_gasoline_dp_factor`, `quote_transfer_percent` y los cinco
 * `quote_policy_*`) salían hasta ahora de la MISMA columna que las de USA, así
 * que el flete desde China estaba forzado a ser el de Estados Unidos.
 * Desde acá cada origen lleva el suyo.
 *
 * El tipo `ChinaFormulaParams` no acepta los params de USA (le faltarían las
 * siete `quote_china_*`), así que la confusión no compila.
 */
export function defaultChinaInputs(
  p: ChinaFormulaParams,
  rates: QuoteRates,
): ChinaInputs {
  return {
    fob_or_msrp: 0,
    purchase_china: null,
    blue_dollar: rates.blue_dollar,
    official_dollar: rates.official_dollar,
    gasoline_dp_factor: p.quote_gasoline_dp_factor,
    export_docs: p.quote_china_export_docs,
    transfer_percent: p.quote_transfer_percent,
    crane: p.quote_china_crane,
    transport: 0,
    deconsolidation: p.quote_china_deconsolidation,
    land_transport: p.quote_china_land_transport,
    logistics_commission: p.quote_china_logistics_commission,
    entry_docs: p.quote_china_entry_docs,
    sure_percent: p.quote_sure_percent,
    flete: p.quote_flete,
    gto_pto: p.quote_gto_pto,
    gto_garage: p.quote_gto_garage,
    utility: p.quote_utility,
    ga_percent: p.quote_china_ga_percent,
    iva_percent: p.quote_china_iva_percent,
    ice_percent: p.quote_china_ice_percent,
    policy_garage_invoice: p.quote_policy_garage_invoice,
    policy_agencia: p.quote_policy_agencia,
    policy_gas_and_sao: p.quote_policy_gas_and_sao,
    policy_sales_invoice: p.quote_policy_sales_invoice,
    policy_storage: p.quote_policy_storage,
    policy_manual_usd: null,
  }
}

// ── Snapshot persistido en quotes.china_snapshot ────────────────────────────
export interface ChinaSnapshot {
  purchase_china: number
  export_docs: number
  transfer: number
  crane: number
  transport: number
  deconsolidation: number
  land_transport: number
  logistics_commission: number
  entry_docs: number
  policy_usd: number
  tc_paralelo: number
  tc_oficial: number
  total_usd: number
  total_bob: number
  /**
   * El total «oficial» (nominal): la suma de las líneas tal como las muestra la
   * tarjeta (cada una a dólar entero, `card-lines.ts`). Lo escribe el motor
   * desde la regla «el total es la suma de las líneas redondeadas»; ausente en
   * toda cotización anterior, y `chinaNominalTotalUsd` sigue con la cuenta
   * vieja para esas (no se recalculan).
   */
  nominal_total_usd?: number
  constants_used: Record<string, number>
  /**
   * MSRP, la base de la póliza. Sólo existe cuando difiere de `purchase_china`;
   * ausente = igual a la compra, que es el caso de toda cotización anterior.
   */
  msrp?: number
  /**
   * Sólo existe (y vale `true`) cuando `policy_usd` es la póliza manual. Con
   * póliza por fórmula la clave no se escribe: el snapshot queda idéntico al
   * de antes de que existiera la póliza manual.
   */
  policy_manual?: true
}

export interface ChinaComputed {
  /** Resultado del motor USA para la póliza (CIF, GA/IVA/ICE, despacho). */
  poliza: QuoteComputed
  transfer: number
  poliza_usd: number
  parallel_total: number
  /**
   * Lo que se paga al paralelo, tal como lo muestra la tarjeta: compra + los
   * ocho componentes, cada uno a dólar entero y sumados. NO es `parallel_total`
   * (que no incluye la compra y va a centavos).
   */
  parallel_side: number
  total_usd: number
  total_bob: number
  total_usd_blue: number
  snapshot: ChinaSnapshot
}

/**
 * Construye los inputs de `computeQuote` para la póliza (base = MSRP).
 *
 * OJO — LOS COEFICIENTES QUE VIAJAN ACÁ SON LOS DE **CHINA**, NO LOS DE USA.
 *
 * China reusa el motor de USA sólo para calcular la póliza, y los 12
 * coeficientes que ese motor necesita (`flete`, `sure_percent`, `gto_*`,
 * `utility`, `gasoline_dp_factor`, los cinco `policy_*`) son de las claves que
 * hasta 20260827000000 los DOS orígenes leían de la misma columna de
 * `app_settings`. Ahora cada versión lleva la suya, y esta función es el único
 * punto donde podrían cruzarse: toma `ChinaInputs`, que salieron de
 * `defaultChinaInputs(params de China)`.
 *
 * Con las v1 los números de los dos orígenes son idénticos, así que pasarle acá
 * los de USA **no movería ni un total y ningún test lo detectaría** — la
 * separación sería falsa hasta el día en que alguien publique un flete distinto
 * para China. Por eso el candado es de tipos (`UsaFormulaParams` y
 * `ChinaFormulaParams` no son asignables entre sí) y hay una aserción dirigida
 * en `scripts/verify-formula-parity.ts`.
 */
function toPolizaInputs(i: ChinaInputs): QuoteInputs {
  return {
    auction: 0,
    crane: 0,
    transport: 0,
    fob_or_msrp: i.fob_or_msrp,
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
 * Constante del motor China ↔ la clave con la que se congela en
 * `china_snapshot.constants_used`.
 *
 * Es la ÚNICA fuente: el snapshot se escribe recorriendo este mapa y
 * `chinaInputsFromSnapshot` lo lee al revés. Antes la lista existía sólo en el
 * literal del snapshot, y "Cotizar de nuevo" no tenía de dónde recuperarla —
 * por eso recotizar una cotización vieja usaba las constantes de hoy.
 *
 * Los nombres del snapshot llevan el prefijo `quote_` porque espejan las claves
 * de `quote_formula_versions.params` de donde salen (antes de 20260827000000,
 * las columnas homónimas de `app_settings`; el vocabulario no cambió).
 */
export const CHINA_CONSTANT_KEYS = {
  export_docs: 'quote_china_export_docs',
  crane: 'quote_china_crane',
  deconsolidation: 'quote_china_deconsolidation',
  land_transport: 'quote_china_land_transport',
  logistics_commission: 'quote_china_logistics_commission',
  entry_docs: 'quote_china_entry_docs',
  transfer_percent: 'quote_transfer_percent',
  gasoline_dp_factor: 'quote_gasoline_dp_factor',
  sure_percent: 'quote_sure_percent',
  flete: 'quote_flete',
  gto_pto: 'quote_gto_pto',
  gto_garage: 'quote_gto_garage',
  utility: 'quote_utility',
  ga_percent: 'quote_china_ga_percent',
  iva_percent: 'quote_china_iva_percent',
  ice_percent: 'quote_china_ice_percent',
  policy_garage_invoice: 'quote_policy_garage_invoice',
  policy_agencia: 'quote_policy_agencia',
  policy_gas_and_sao: 'quote_policy_gas_and_sao',
  policy_sales_invoice: 'quote_policy_sales_invoice',
  policy_storage: 'quote_policy_storage',
} as const

/** Las constantes del motor China (todo `ChinaInputs` menos precio y TC). */
export type ChinaConstantField = keyof typeof CHINA_CONSTANT_KEYS

/**
 * Recupera del snapshot las constantes con las que se calculó la cotización.
 * Devuelve sólo las que estén presentes: una cotización vieja puede no tener
 * todas, y las que falten caen en el default global.
 */
export function chinaInputsFromSnapshot(
  constantsUsed: Record<string, unknown> | null | undefined,
): Partial<Record<ChinaConstantField, number>> {
  if (!constantsUsed) {
    return {}
  }
  const out: Partial<Record<ChinaConstantField, number>> = {}
  for (const [field, snapKey] of Object.entries(CHINA_CONSTANT_KEYS)) {
    const v = constantsUsed[snapKey]
    if (typeof v === 'number' && !isNaN(v)) {
      out[field as ChinaConstantField] = v
    }
  }
  return out
}

/**
 * Excepción puntual a "lo que falta cae en el default global"
 * (`chinaInputsFromSnapshot`): desconsolidación y transporte terrestre no
 * existían antes de agregarse al motor, así que si vienen de una cotización
 * EXISTENTE (`constants` no es `undefined` — se está editando o recotizando)
 * y no las trae, valen 0 — no el default global de HOY (900/600) — porque esa
 * cotización nunca cobró estos dos ítems: usar el default de hoy le sumaría
 * plata al reabrirla, violando que una cotización ya emitida no cambia de
 * total. Sin `constants` (cotización nueva, sin origen) devuelve `{}` y el
 * default global gana, como el resto de las constantes.
 */
export function resolveNewChinaComponents(
  constants: Partial<Record<ChinaConstantField, number>> | undefined,
): Partial<Pick<ChinaInputs, 'deconsolidation' | 'land_transport'>> {
  if (!constants) {
    return {}
  }
  return {
    deconsolidation: constants.deconsolidation ?? 0,
    land_transport: constants.land_transport ?? 0,
  }
}

/**
 * Total "oficial" de una cotización China. No hay columna que lo guarde: las
 * nuevas lo llevan en `china_snapshot.nominal_total_usd` (la suma de las líneas
 * redondeadas del motor) y las anteriores lo derivan en presentación como la
 * suma de los diez componentes
 * en dólares que `china_snapshot` ya guarda para toda cotización escrita por
 * el motor (`purchase_china`, `export_docs`, `transfer`, `crane`,
 * `transport`, `deconsolidation`, `land_transport`, `logistics_commission`,
 * `entry_docs`, `policy_usd`).
 *
 * Identidad contra el paralelo (`total_usd` del snapshot): la brecha es
 * exactamente `policy_usd * (1 - tc_oficial / tc_paralelo)` — la póliza es el
 * único tramo que el motor paga al oficial en vez de al paralelo, así que es
 * el único que diverge entre las dos formas de expresar el dólar. Ver el test
 * que fija esta identidad en `build-quote-china.test.ts`.
 *
 * Devuelve `0` si al snapshot le faltan estos campos — no es una garantía de
 * cotización inválida, es la señal de que el snapshot es anterior a este
 * cálculo o no salió del motor (ej. las filas sembradas por
 * `supabase/seed/06_comercial.sql`, que no llevan `purchase_china` ni
 * `policy_usd`).
 */
export function chinaNominalTotalUsd(
  snapshot: Record<string, unknown> | null | undefined,
): number {
  if (!snapshot) {
    return 0
  }
  const num = (key: string): number => {
    const v = snapshot[key]
    return typeof v === 'number' && !Number.isNaN(v) ? v : 0
  }
  // Las cotizaciones nuevas guardan el total nominal que armó el motor (suma de
  // las líneas redondeadas): se usa tal cual. Las anteriores no lo traen y
  // siguen con la cuenta de abajo, para que no cambien.
  const stored = snapshot['nominal_total_usd']
  if (typeof stored === 'number' && !Number.isNaN(stored)) {
    return stored
  }
  return round(
    num('purchase_china') +
      num('export_docs') +
      num('transfer') +
      num('crane') +
      num('transport') +
      num('deconsolidation') +
      num('land_transport') +
      num('logistics_commission') +
      num('entry_docs') +
      num('policy_usd'),
  )
}

/**
 * Compra en China vigente: la fijada (`purchase_china`) o, vinculada, el MSRP.
 * `!= null` también cubre a un cliente que no mande el campo.
 */
export function chinaPurchase(
  i: Pick<ChinaInputs, 'fob_or_msrp' | 'purchase_china'>,
): number {
  return i.purchase_china ?? i.fob_or_msrp
}

/**
 * Mensaje de error si el MSRP o la compra fijada no son válidos, `null` si lo
 * son. Un MSRP en 0 sólo vale con póliza manual: con fórmula la póliza se
 * calcularía sobre nada y la cotización saldría sin póliza sin avisar. Las
 * actions lo corren antes de calcular: el motor es puro y no rechaza nada.
 */
export function chinaPricesError(
  inputs: Pick<
    ChinaInputs,
    'fob_or_msrp' | 'purchase_china' | 'policy_manual_usd'
  >,
): string | null {
  const msrp: unknown = inputs.fob_or_msrp
  if (typeof msrp !== 'number' || !Number.isFinite(msrp) || msrp < 0) {
    return 'El MSRP debe ser un número mayor o igual a 0.'
  }
  const purchase: unknown = inputs.purchase_china
  if (
    purchase != null &&
    (typeof purchase !== 'number' || !Number.isFinite(purchase) || purchase < 0)
  ) {
    return 'La compra en China debe ser un número mayor o igual a 0.'
  }
  if (msrp === 0 && inputs.policy_manual_usd == null) {
    return 'El MSRP no puede ser 0 si la póliza se calcula por fórmula: ingresa el MSRP o fija la póliza a mano.'
  }
  return null
}

/**
 * Mensaje de error si `policy_manual_usd` no es válida, `null` si lo es.
 * `null`/`undefined` = póliza por fórmula. Las actions lo corren antes de
 * calcular: el motor es puro y no rechaza nada.
 */
export function chinaPolicyManualError(
  inputs: Pick<ChinaInputs, 'policy_manual_usd'>,
): string | null {
  const v: unknown = inputs.policy_manual_usd
  if (v == null) {
    return null
  }
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) {
    return 'La póliza manual debe ser un número mayor o igual a 0.'
  }
  return null
}

export function computeChinaQuote(i: ChinaInputs): ChinaComputed {
  const poliza = computeQuote(toPolizaInputs(i))

  // La compra es lo que se paga; el MSRP sólo es la base de la póliza.
  const purchase = chinaPurchase(i)

  // La transferencia es el % sobre (compra China + documentos de exportación).
  const transfer = round((purchase + i.export_docs) * i.transfer_percent)

  // Impuestos + póliza (USD oficiales). La manual reemplaza a la fórmula tal
  // cual, sin redondear; `poliza` se sigue calculando igual pero ya no decide
  // el total. `!= null` también cubre a un cliente que no mande el campo.
  const manual = i.policy_manual_usd ?? null
  const policyManual = manual !== null
  const poliza_usd =
    manual ?? round(poliza.computed_tax_total + poliza.computed_policy)

  // Extras que van al TC paralelo
  const parallel_total =
    i.export_docs +
    transfer +
    i.crane +
    i.transport +
    i.deconsolidation +
    i.land_transport +
    i.logistics_commission +
    i.entry_docs

  // El total es la suma de las LÍNEAS tal como las muestra la tarjeta: cada una
  // a dólar entero (`card-lines.ts`), sobre el valor a centavos que recibe el
  // card-context (transferencia y póliza a `round`). Los Bs salen de esas mismas
  // líneas redondeadas.
  const parallel_side = sumCardLines([
    purchase,
    i.export_docs,
    transfer,
    i.crane,
    i.transport,
    i.deconsolidation,
    i.land_transport,
    i.logistics_commission,
    i.entry_docs,
  ])
  const policy_line = roundCardLine(poliza_usd)

  // Total en Bs:
  // Compra + extras -> paralelo
  // Póliza -> oficial
  const total_bob = round(
    parallel_side * i.blue_dollar + policy_line * i.official_dollar,
  )

  // Total expresado en USD paralelo
  const total_usd = i.blue_dollar > 0 ? round(total_bob / i.blue_dollar) : 0

  const total_usd_blue = total_usd

  const snapshot: ChinaSnapshot = {
    purchase_china: purchase,
    export_docs: i.export_docs,
    transfer,
    crane: i.crane,
    transport: i.transport,
    deconsolidation: i.deconsolidation,
    land_transport: i.land_transport,
    logistics_commission: i.logistics_commission,
    entry_docs: i.entry_docs,
    policy_usd: poliza_usd,
    tc_paralelo: i.blue_dollar,
    tc_oficial: i.official_dollar,
    total_usd,
    total_bob,
    nominal_total_usd: parallel_side + policy_line,
    // Derivado de CHINA_CONSTANT_KEYS, no de una lista aparte: así lo que se
    // congela y lo que "Cotizar de nuevo" recupera no pueden divergir.
    constants_used: Object.fromEntries(
      Object.entries(CHINA_CONSTANT_KEYS).map(([field, snapKey]) => [
        snapKey,
        i[field as ChinaConstantField],
      ]),
    ),
    ...(policyManual ? { policy_manual: true as const } : {}),
    ...(i.fob_or_msrp !== purchase ? { msrp: i.fob_or_msrp } : {}),
  }

  return {
    poliza,
    transfer,
    poliza_usd,
    parallel_total,
    parallel_side,
    total_usd,
    total_bob,
    total_usd_blue,
    snapshot,
  }
}

// ── Fila persistida en public.quotes ────────────────────────────────────────

/** Vínculos/clasificación de una cotización China. */
export interface ChinaLinks {
  catalog_vehicle_id?: string | null
  /** Vehículo del catálogo Oficina, cuando la venta sale de la oficina. */
  office_vehicle_id?: string | null
  lead_id?: string | null
  title?: string | null
  kind?: QuoteKind | undefined
  exchange_mode?: ExchangeMode | null
  show_bob?: boolean
  /** Ver `QuoteLinks.formula_version_id`. */
  formula_version_id?: string | null
  // Factura del proveedor. Se ignoran si la cotización no es final, igual
  // que hace el wizard USA.
  invoice_number?: string | null
  invoice_url?: string | null
  invoice_amount_usd?: number | null
  invoice_date?: string | null
}

/**
 * Construye la fila de `public.quotes` para una cotización China.
 *
 * LA LISTA DE CAMPOS ES DELIBERADAMENTE CORTA. Todo lo que NO está acá queda en
 * su DEFAULT (al insertar) o intacto (al actualizar), y eso es correcto:
 *
 * - `computed_tax_ga/iva/ice/total`, `computed_cif`, `computed_policy`,
 *   `computed_total_unified` y `constants_snapshot` se quedan en `NULL`. Esos
 *   números SÍ existen en China, pero viven dentro de `china_snapshot`
 *   (`policy_usd`, `constants_used`), no en las columnas planas, que son del
 *   modelo USA.
 * - `auction`, `commission`, `documentation`, `fees_percent`,
 *   `participation_guarantee_percent` y `show_participation_guarantee` se
 *   quedan en sus defaults, que son valores de USA (500, 700, 0.13…) y en una
 *   cotización China no significan nada.
 *
 * No es un olvido: escribir la fila completa desde el update ROMPERÍA esta
 * convención sin dar error de tipos ni de lint, y dejaría cotizaciones China
 * con impuestos USA calculados. Por eso insert y update comparten esta única
 * función en vez de repetir la lista cada uno.
 */
export function chinaQuoteRow(
  inputs: ChinaInputs,
  computed: ChinaComputed,
  links: ChinaLinks = {},
): Omit<TablesInsert<'quotes'>, 'created_by'> {
  const isFinal = (links.kind ?? 'preliminary') === 'final'
  return {
    import_source: 'china',
    kind: links.kind ?? 'preliminary',
    catalog_vehicle_id: links.catalog_vehicle_id ?? null,
    office_vehicle_id: links.office_vehicle_id ?? null,
    lead_id: links.lead_id ?? null,
    title: links.title ?? null,
    exchange_mode: links.exchange_mode ?? null,
    show_bob: links.show_bob ?? false,
    formula_version_id: links.formula_version_id ?? null,
    // La columna es la compra en China, no el MSRP: el MSRP vive en el snapshot.
    fob_or_msrp: computed.snapshot.purchase_china,
    transport: inputs.transport,
    blue_dollar: inputs.blue_dollar,
    official_dollar: inputs.official_dollar,
    computed_total_usd: computed.total_usd,
    computed_total_bob: computed.total_bob,
    computed_total_usd_blue: computed.total_usd_blue,
    china_snapshot: computed.snapshot as unknown as Json,
    // Sólo una cotización final lleva invoice. Pasar a preventa lo limpia,
    // que es lo mismo que hace el wizard USA al guardar.
    invoice_number: isFinal ? (links.invoice_number ?? null) : null,
    invoice_url: isFinal ? (links.invoice_url ?? null) : null,
    invoice_amount_usd: isFinal ? (links.invoice_amount_usd ?? null) : null,
    invoice_date: isFinal ? (links.invoice_date ?? null) : null,
  }
}
