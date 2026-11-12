import type { Json, TablesInsert } from '@/types/database'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import {
  TABLE_VALUE_INPUT_KEY,
  tableValueInputToStore,
} from '@/features/cotizaciones/lib/vehicle-type'
import {
  roundCardLine,
  sumCardLines,
  usaNationalizationLine,
} from '@/features/cotizaciones/lib/card-lines'
import type {
  QuoteRates,
  UsaFormulaParams,
} from '@/features/configuracion/lib/quote-formula'

/**
 * All editable inputs for a quote. Fields that start at 0 are per-vehicle;
 * the rest default from app_settings but can be overridden per quote.
 */
export interface QuoteInputs {
  // ── Per-vehicle (start empty) ──────────────────────────────────────────
  auction: number
  crane: number
  transport: number
  fob_or_msrp: number
  hybrid_export_cost: number // Additional cost for hybrid vehicles (blue $)

  // Optional special USA account: when enabled, sums into usdCosts (blue $)
  // AND joins the transfer-commission base (auction + fees + this). NOT part
  // of CIF/taxes. Starts OFF. Optional so non-USA callers (China, which
  // reuse computeQuote) don't need to supply it — absent = disabled.
  special_usa_account_enabled?: boolean
  special_usa_account?: number

  // ── Business constants (default from app_settings, overridable) ────────
  commission: number
  documentation: number
  blue_dollar: number
  official_dollar: number
  fees_percent: number
  transfer_percent: number

  // CIF factors
  gasoline_dp_factor: number
  sure_percent: number
  flete: number
  gto_pto: number
  gto_garage: number
  utility: number

  // Bolivian import taxes
  ga_percent: number
  iva_percent: number
  ice_percent: number

  // Despacho / póliza fees
  policy_garage_invoice: number
  policy_agencia: number
  policy_gas_and_sao: number
  policy_sales_invoice: number
  policy_storage: number

  // Participation guarantee (% of auction, displayed separately)
  participation_guarantee_percent: number
}

/** All computed values returned by computeQuote. */
export interface QuoteComputed {
  computed_fees: number
  computed_transfer_usa: number
  computed_cif: number
  computed_tax_ga: number
  computed_tax_iva: number
  computed_tax_ice: number
  computed_tax_total: number
  computed_policy: number
  computed_total_usd: number
  computed_total_bob: number
  computed_total_usd_blue: number
  /** Separate charge (~15% of auction). NOT included in computed_total_usd. */
  computed_participation_guarantee: number
  breakdown: {
    fob_base: number
    freight: number
    insurance: number
    fixed_costs: number
  }
  /**
   * Las dos sumas de líneas con que se armó el total, tal como las muestra la
   * tarjeta (cada línea a dólar entero, `card-lines.ts`): el lado EE. UU. (se
   * paga al paralelo) y la fila «Nacionalización» (impuestos + póliza, al
   * oficial). No se guardan en columnas.
   */
  lines: { usa_side: number; nationalization: number }
  constants_snapshot: Record<string, number | boolean>
}

/**
 * Valores por defecto del wizard USA.
 *
 * `p` son los `params` de la versión PUBLICADA de USA
 * (`quote_formula_versions`), no la fila de `app_settings`: desde
 * 20260827000000 las 21 constantes de este origen viven en su propia versión, y
 * las columnas homónimas de `app_settings` quedaron inertes. Los dos tipos de
 * cambio siguen viniendo de `app_settings` porque NO se versionan, y por eso
 * llegan aparte.
 *
 * Los `??` de abajo son vestigiales —las columnas de las que salió la v1 son
 * `NOT NULL`, así que ningún valor puede faltar— y se conservan tal cual para
 * que este cambio no pueda mover un número ni en el caso raro.
 */
export function defaultInputs(
  p: UsaFormulaParams,
  rates: QuoteRates,
): QuoteInputs {
  return {
    auction: 0,
    crane: 0,
    transport: 0,
    fob_or_msrp: 0,
    hybrid_export_cost: p.quote_hybrid_export_cost ?? 0,
    special_usa_account_enabled: false,
    special_usa_account: p.quote_special_usa_account ?? 1000,
    commission: p.quote_commission,
    documentation: p.quote_documentation,
    blue_dollar: rates.blue_dollar,
    official_dollar: rates.official_dollar,
    fees_percent: p.quote_fees_percent,
    transfer_percent: p.quote_transfer_percent,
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
    participation_guarantee_percent:
      p.quote_participation_guarantee_percent ?? 0.15,
  }
}

/**
 * Transparent Bolivian vehicle-import cost model.
 * All coefficients come from the input (defaulted from app_settings but
 * overridable per-quote). No settings object is read here directly.
 */
export function computeQuote(input: QuoteInputs): QuoteComputed {
  const round = (n: number) => Math.round(n * 100) / 100

  const fobRaw = input.fob_or_msrp > 0 ? input.fob_or_msrp : input.auction
  const fobBase = fobRaw * input.gasoline_dp_factor

  // --- USA-side costs --------------------------------------------------
  const fees = input.auction > 0 ? input.auction * input.fees_percent : 0
  // Optional special USA account: only when enabled, blue $, no CIF/taxes.
  // Joins the transfer-commission base, alongside auction and fees.
  const specialUsa = input.special_usa_account_enabled
    ? (input.special_usa_account ?? 0)
    : 0
  const transferUsa =
    (input.auction + fees + specialUsa) * input.transfer_percent

  // --- CIF (Cost + Insurance + Freight) --------------------------------
  const freight = input.flete
  const insurance = fobBase * input.sure_percent
  const fixedCosts = input.gto_pto + input.gto_garage + input.utility
  const cif = fobBase + insurance + freight + fixedCosts

  // --- Bolivian import taxes ------------------------------------------
  const taxGa = cif * input.ga_percent
  const taxIce = (cif + taxGa) * input.ice_percent
  const taxIva = (cif + taxGa) * input.iva_percent
  const taxTotal = taxGa + taxIva + taxIce

  // --- Despacho / póliza ----------------------------------------------
  const policy =
    input.policy_garage_invoice +
    input.policy_agencia +
    input.policy_gas_and_sao +
    input.policy_sales_invoice +
    input.policy_storage

  // --- Totals ----------------------------------------------------------
  // El total es la suma de las LÍNEAS tal como las muestra la tarjeta: cada
  // una a dólar entero (`card-lines.ts`, la misma regla que `formatInteger`),
  // y cada una redondeada sobre el valor que recibe el card-context (el
  // `computed_*` a centavos). La nacionalización es UNA fila: póliza + GA + ICE
  // + IVA a centavos, redondeada una vez.
  // USA-side costs convert at blue/parallel rate.
  // Bolivian import taxes + policy fees convert at official rate.
  // hybrid_export_cost is paid on the USA side → blue rate.
  const usaSide = sumCardLines([
    input.auction,
    round(fees),
    round(transferUsa),
    input.crane,
    input.transport,
    input.commission,
    input.documentation,
    input.hybrid_export_cost,
    specialUsa,
  ])
  const nationalization = roundCardLine(
    usaNationalizationLine({
      computed_policy: round(policy),
      computed_tax_ga: round(taxGa),
      computed_tax_ice: round(taxIce),
      computed_tax_iva: round(taxIva),
    }),
  )

  const totalUsd = usaSide + nationalization

  const totalBob =
    usaSide * input.blue_dollar + nationalization * input.official_dollar

  const totalUsdBlue = input.blue_dollar > 0 ? totalBob / input.blue_dollar : 0

  // Separate charge; not included in totals.
  const participationGuarantee =
    input.auction * input.participation_guarantee_percent

  return {
    computed_fees: round(fees),
    computed_transfer_usa: round(transferUsa),
    computed_cif: round(cif),
    computed_tax_ga: round(taxGa),
    computed_tax_iva: round(taxIva),
    computed_tax_ice: round(taxIce),
    computed_tax_total: round(taxTotal),
    computed_policy: round(policy),
    computed_total_usd: round(totalUsd),
    computed_total_bob: round(totalBob),
    computed_total_usd_blue: round(totalUsdBlue),
    computed_participation_guarantee: round(participationGuarantee),
    breakdown: {
      fob_base: round(fobBase),
      freight: round(freight),
      insurance: round(insurance),
      fixed_costs: round(fixedCosts),
    },
    lines: { usa_side: usaSide, nationalization },
    constants_snapshot: {
      gasoline_dp_factor: input.gasoline_dp_factor,
      sure_percent: input.sure_percent,
      flete: input.flete,
      gto_pto: input.gto_pto,
      gto_garage: input.gto_garage,
      utility: input.utility,
      ga_percent: input.ga_percent,
      iva_percent: input.iva_percent,
      ice_percent: input.ice_percent,
      policy_garage_invoice: input.policy_garage_invoice,
      policy_agencia: input.policy_agencia,
      policy_gas_and_sao: input.policy_gas_and_sao,
      policy_sales_invoice: input.policy_sales_invoice,
      policy_storage: input.policy_storage,
      computed_policy_total: round(policy),
      special_usa_account: input.special_usa_account ?? 0,
      special_usa_account_enabled: input.special_usa_account_enabled ?? false,
    },
  }
}

/** Vínculos/clasificación de la cotización, además de los montos calculados. */
export interface QuoteLinks {
  vehicle_id?: string | null
  /** Vehículo del catálogo Oficina, cuando la venta sale de la oficina. */
  office_vehicle_id?: string | null
  lead_id?: string | null
  vehicle_type?: string | null
  /**
   * El valor tabla que cargó el asesor. Sólo se guarda con USA → Chile, donde
   * `fob_or_msrp` va en 0: queda en `constants_snapshot.table_value_input`
   * (`tableValueInputToStore`) para poder recuperarlo al pasar a otro tipo.
   */
  table_value_input?: number | null
  reference_url?: string | null
  kind?: string | null
  invoice_number?: string | null
  invoice_url?: string | null
  invoice_amount_usd?: number | null
  invoice_date?: string | null
  title?: string | null
  show_participation_guarantee?: boolean
  exchange_mode?: ExchangeMode | null
  show_bob?: boolean
  /**
   * De qué versión de la fórmula salieron los valores por defecto de esta
   * cotización. `null` = anterior al versionado, y se queda en `null`. NO hace
   * falta para reproducir el total —eso ya está en `constants_snapshot`— es
   * para explicarlo y auditarlo.
   */
  formula_version_id?: string | null
}

/**
 * El valor tabla de entrada para el snapshot: sólo con USA → Chile y si es > 0.
 * Lo decide acá y no la pantalla, porque el servidor recalcula con lo que llega.
 */
function tableValueInputEntry(links: QuoteLinks): Record<string, number> {
  const v = tableValueInputToStore(links.vehicle_type, links.table_value_input)
  return v === undefined ? {} : { [TABLE_VALUE_INPUT_KEY]: v }
}

/** Builds the row to insert into public.quotes. */
export function quoteInsertRow(
  input: QuoteInputs,
  computed: QuoteComputed,
  createdBy: string,
  links: QuoteLinks = {},
): TablesInsert<'quotes'> {
  return {
    // Direct DB columns from input
    auction: input.auction,
    crane: input.crane,
    transport: input.transport,
    fob_or_msrp: input.fob_or_msrp,
    blue_dollar: input.blue_dollar,
    official_dollar: input.official_dollar,
    commission: input.commission,
    documentation: input.documentation,
    fees_percent: input.fees_percent,
    transfer_percent: input.transfer_percent,
    hybrid_export_cost: input.hybrid_export_cost,
    special_usa_account_enabled: input.special_usa_account_enabled ?? false,
    special_usa_account: input.special_usa_account ?? null,
    // Computed columns
    computed_fees: computed.computed_fees,
    computed_transfer_usa: computed.computed_transfer_usa,
    computed_cif: computed.computed_cif,
    computed_tax_ga: computed.computed_tax_ga,
    computed_tax_iva: computed.computed_tax_iva,
    computed_tax_ice: computed.computed_tax_ice,
    computed_tax_total: computed.computed_tax_total,
    computed_policy: computed.computed_policy,
    computed_total_usd: computed.computed_total_usd,
    computed_total_bob: computed.computed_total_bob,
    computed_total_usd_blue: computed.computed_total_usd_blue,
    participation_guarantee: computed.computed_participation_guarantee,
    participation_guarantee_percent: input.participation_guarantee_percent,
    show_participation_guarantee: links.show_participation_guarantee ?? true,
    exchange_mode: links.exchange_mode ?? null,
    show_bob: links.show_bob ?? false,
    formula_version_id: links.formula_version_id ?? null,
    // JSONB snapshot of overridable constants + classification fields
    constants_snapshot: {
      ...computed.constants_snapshot,
      ...(links.vehicle_type != null
        ? { vehicle_type: links.vehicle_type }
        : {}),
      ...tableValueInputEntry(links),
    } as unknown as Json,
    created_by: createdBy,
    vehicle_id: links.vehicle_id ?? null,
    office_vehicle_id: links.office_vehicle_id ?? null,
    lead_id: links.lead_id ?? null,
    reference_url: links.reference_url ?? null,
    ...(links.kind ? { kind: links.kind } : {}),
    ...(links.invoice_number != null
      ? { invoice_number: links.invoice_number }
      : {}),
    ...(links.invoice_url != null ? { invoice_url: links.invoice_url } : {}),
    ...(links.invoice_amount_usd != null
      ? { invoice_amount_usd: links.invoice_amount_usd }
      : {}),
    ...(links.invoice_date != null ? { invoice_date: links.invoice_date } : {}),
    ...(links.title != null ? { title: links.title } : {}),
  }
}
