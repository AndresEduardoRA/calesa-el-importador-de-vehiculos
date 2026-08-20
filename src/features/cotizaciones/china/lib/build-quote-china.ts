import type {
  AppSettings,
  Json,
  QuoteKind,
  TablesInsert,
} from '@/types/database'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import {
  computeQuote,
  type QuoteComputed,
  type QuoteInputs,
} from '@/features/cotizaciones/usa/lib/build-quote-usa'

/**
 * Motor de cálculo de cotizaciones China — espejo de `quote.ts`, con deltas.
 *
 * - La **póliza** reutiliza el motor de USA (`computeQuote`) con base = compra
 *   China (FOB = compra × factor DP, seguro, CIF, GA/IVA/ICE, despacho). Es la
 *   parte que se paga al TC oficial.
 * - El resto de componentes (compra, documentos exportación, transferencia,
 *   grúa, transporte, comisión logística, documentos de ingreso) se pagan al
 *   TC paralelo.
 */

const round = (n: number) => Math.round(n * 100) / 100

// ── Inputs editables (mismos coeficientes que USA + componentes China) ──────
export interface ChinaInputs {
  // Referencia / TC
  fob_or_msrp: number // compra China (también base de la póliza)
  blue_dollar: number // TC paralelo
  official_dollar: number // TC oficial
  gasoline_dp_factor: number

  // Componentes a TC paralelo (default de app_settings, editables)
  export_docs: number
  transfer_percent: number
  crane: number
  transport: number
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
}

export function defaultChinaInputs(s: AppSettings): ChinaInputs {
  return {
    fob_or_msrp: 0,
    blue_dollar: s.quote_blue_dollar,
    official_dollar: s.quote_official_dollar,
    gasoline_dp_factor: s.quote_gasoline_dp_factor,
    export_docs: s.quote_china_export_docs,
    transfer_percent: s.quote_transfer_percent,
    crane: s.quote_china_crane,
    transport: 0,
    logistics_commission: s.quote_china_logistics_commission,
    entry_docs: s.quote_china_entry_docs,
    sure_percent: s.quote_sure_percent,
    flete: s.quote_flete,
    gto_pto: s.quote_gto_pto,
    gto_garage: s.quote_gto_garage,
    utility: s.quote_utility,
    ga_percent: s.quote_china_ga_percent,
    iva_percent: s.quote_china_iva_percent,
    ice_percent: s.quote_china_ice_percent,
    policy_garage_invoice: s.quote_policy_garage_invoice,
    policy_agencia: s.quote_policy_agencia,
    policy_gas_and_sao: s.quote_policy_gas_and_sao,
    policy_sales_invoice: s.quote_policy_sales_invoice,
    policy_storage: s.quote_policy_storage,
  }
}

// ── Snapshot persistido en quotes.china_snapshot ────────────────────────────
export interface ChinaSnapshot {
  purchase_china: number
  export_docs: number
  transfer: number
  crane: number
  transport: number
  logistics_commission: number
  entry_docs: number
  policy_usd: number
  tc_paralelo: number
  tc_oficial: number
  total_usd: number
  total_bob: number
  constants_used: Record<string, number>
}

export interface ChinaComputed {
  /** Resultado del motor USA para la póliza (CIF, GA/IVA/ICE, despacho). */
  poliza: QuoteComputed
  transfer: number
  poliza_usd: number
  parallel_total: number
  total_usd: number
  total_bob: number
  total_usd_blue: number
  snapshot: ChinaSnapshot
}

/** Construye los inputs de `computeQuote` para la póliza (base = compra). */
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
 * de `app_settings` de donde salieron.
 */
export const CHINA_CONSTANT_KEYS = {
  export_docs: 'quote_china_export_docs',
  crane: 'quote_china_crane',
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

export function computeChinaQuote(i: ChinaInputs): ChinaComputed {
  const poliza = computeQuote(toPolizaInputs(i))

  // La transferencia es el % sobre (compra China + documentos de exportación).
  const transfer = round((i.fob_or_msrp + i.export_docs) * i.transfer_percent)

  // Impuestos + póliza (USD oficiales)
  const poliza_usd = round(poliza.computed_tax_total + poliza.computed_policy)

  // Extras que van al TC paralelo
  const parallel_total =
    i.export_docs +
    transfer +
    i.crane +
    i.transport +
    i.logistics_commission +
    i.entry_docs

  // Total en Bs:
  // FOB/MSRP -> paralelo
  // Extras -> paralelo
  // Póliza -> oficial
  const total_bob = round(
    i.fob_or_msrp * i.blue_dollar +
      parallel_total * i.blue_dollar +
      poliza_usd * i.official_dollar,
  )

  // Total expresado en USD paralelo
  const total_usd = i.blue_dollar > 0 ? round(total_bob / i.blue_dollar) : 0

  const total_usd_blue = total_usd

  const snapshot: ChinaSnapshot = {
    purchase_china: i.fob_or_msrp,
    export_docs: i.export_docs,
    transfer,
    crane: i.crane,
    transport: i.transport,
    logistics_commission: i.logistics_commission,
    entry_docs: i.entry_docs,
    policy_usd: poliza_usd,
    tc_paralelo: i.blue_dollar,
    tc_oficial: i.official_dollar,
    total_usd,
    total_bob,
    // Derivado de CHINA_CONSTANT_KEYS, no de una lista aparte: así lo que se
    // congela y lo que "Cotizar de nuevo" recupera no pueden divergir.
    constants_used: Object.fromEntries(
      Object.entries(CHINA_CONSTANT_KEYS).map(([field, snapKey]) => [
        snapKey,
        i[field as ChinaConstantField],
      ]),
    ),
  }

  return {
    poliza,
    transfer,
    poliza_usd,
    parallel_total,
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
    fob_or_msrp: inputs.fob_or_msrp,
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
