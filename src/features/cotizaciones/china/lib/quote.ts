import type { AppSettings } from "@/types/database";
import {
  computeQuote,
  type QuoteComputed,
  type QuoteInputs,
} from "@/features/cotizaciones/usa/lib/quote";
import type {
  QuoteExportData,
  QuoteGroup,
  QuoteLineItem,
} from "@/features/cotizaciones/usa/components/quote/client-quote-result-image";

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

const round = (n: number) => Math.round(n * 100) / 100;

// ── Inputs editables (mismos coeficientes que USA + componentes China) ──────
export interface ChinaInputs {
  // Referencia / TC
  fob_or_msrp: number; // compra China (también base de la póliza)
  blue_dollar: number; // TC paralelo
  official_dollar: number; // TC oficial
  gasoline_dp_factor: number;

  // Componentes a TC paralelo (default de app_settings, editables)
  export_docs: number;
  transfer_percent: number;
  crane: number;
  transport: number;
  logistics_commission: number;
  entry_docs: number;

  // CIF / impuestos / despacho (config avanzada — para la póliza)
  sure_percent: number;
  flete: number;
  gto_pto: number;
  gto_garage: number;
  utility: number;
  ga_percent: number;
  iva_percent: number;
  ice_percent: number;
  policy_garage_invoice: number;
  policy_agencia: number;
  policy_gas_and_sao: number;
  policy_sales_invoice: number;
  policy_storage: number;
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
  };
}

// ── Snapshot persistido en quotes.china_snapshot ────────────────────────────
export interface ChinaSnapshot {
  purchase_china: number;
  export_docs: number;
  transfer: number;
  crane: number;
  transport: number;
  logistics_commission: number;
  entry_docs: number;
  policy_usd: number;
  tc_paralelo: number;
  tc_oficial: number;
  total_usd: number;
  total_bob: number;
  constants_used: Record<string, number>;
}

export interface ChinaComputed {
  /** Resultado del motor USA para la póliza (CIF, GA/IVA/ICE, despacho). */
  poliza: QuoteComputed;
  transfer: number;
  poliza_usd: number;
  parallel_total: number;
  total_usd: number;
  total_bob: number;
  total_usd_blue: number;
  snapshot: ChinaSnapshot;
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
  };
}

export function computeChinaQuote(i: ChinaInputs): ChinaComputed {
  const poliza = computeQuote(toPolizaInputs(i));

  // La transferencia es el % sobre (compra China + documentos de exportación).
  const transfer = round((i.fob_or_msrp + i.export_docs) * i.transfer_percent);

  // Impuestos + póliza (USD oficiales)
  const poliza_usd = round(poliza.computed_tax_total + poliza.computed_policy);

  // Extras que van al TC paralelo
  const parallel_total =
    i.export_docs +
    transfer +
    i.crane +
    i.transport +
    i.logistics_commission +
    i.entry_docs;

  // Total en Bs:
  // FOB/MSRP -> paralelo
  // Extras -> paralelo
  // Póliza -> oficial
  const total_bob = round(
    i.fob_or_msrp * i.blue_dollar +
      parallel_total * i.blue_dollar +
      poliza_usd * i.official_dollar,
  );

  // Total expresado en USD paralelo
  const total_usd = i.blue_dollar > 0 ? round(total_bob / i.blue_dollar) : 0;

  const total_usd_blue = total_usd;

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
    constants_used: {
      quote_china_export_docs: i.export_docs,
      quote_china_crane: i.crane,
      quote_china_logistics_commission: i.logistics_commission,
      quote_china_entry_docs: i.entry_docs,
      quote_transfer_percent: i.transfer_percent,
      quote_gasoline_dp_factor: i.gasoline_dp_factor,
      quote_sure_percent: i.sure_percent,
      quote_flete: i.flete,
      quote_gto_pto: i.gto_pto,
      quote_gto_garage: i.gto_garage,
      quote_utility: i.utility,
      quote_china_ga_percent: i.ga_percent,
      quote_china_iva_percent: i.iva_percent,
      quote_china_ice_percent: i.ice_percent,
      quote_policy_garage_invoice: i.policy_garage_invoice,
      quote_policy_agencia: i.policy_agencia,
      quote_policy_gas_and_sao: i.policy_gas_and_sao,
      quote_policy_sales_invoice: i.policy_sales_invoice,
      quote_policy_storage: i.policy_storage,
    },
  };

  return {
    poliza,
    transfer,
    poliza_usd,
    parallel_total,
    total_usd,
    total_bob,
    total_usd_blue,
    snapshot,
  };
}

// ── Construcción de la tarjeta exportable desde el snapshot ──────────────────

function snapNum(snap: Record<string, unknown> | null, key: string): number {
  const v = snap?.[key];
  return typeof v === "number" ? v : 0;
}

/**
 * Convierte un `china_snapshot` (jsonb) al formato de `QuoteExportCard`.
 * No recalcula: usa los valores guardados (valor histórico).
 *
 * Estructura espejo de la tarjeta de referencia (3 grupos de pago):
 *   1) Paralelo · "1er pago"  → Compra, Documentos exportación, Transferencia
 *   2) Paralelo · "2do pago"  → Costos de importación (grúa + transp. + com. + ingreso)
 *   3) Oficial  · póliza      → Nacionalización (muestra el TC oficial)
 */
export function buildChinaExportData(params: {
  quoteId: string;
  date: string;
  title: string;
  asesor: string;
  snapshot: Record<string, unknown> | null;
  exchangeMode?: "official" | "blue" | "both";
  showBob?: boolean;
  hideCurrency?: boolean;
}): QuoteExportData {
  const s = params.snapshot;

  const tcParalelo = snapNum(s, "tc_paralelo");
  const tcOficial = snapNum(s, "tc_oficial");
  const totalUsd = snapNum(s, "total_usd");
  const totalBob = snapNum(s, "total_bob");

  // ── Grupo 1 (paralelo · 1er pago) ──────────────────────────────────────
  const firstItems: QuoteLineItem[] = [
    {
      label: "COMPRA EN CHINA",
      value: snapNum(s, "purchase_china"),
      description: "Precio de compra en China",
    },
    {
      label: "DOCUMENTOS DE EXPORTACIÓN",
      value: snapNum(s, "export_docs"),
      description: "Documentos de exportación China",
    },
    {
      label: "TRANSFERENCIA A CHINA",
      value: snapNum(s, "transfer"),
      description: "Comisión + 4% (transferencia a China)",
    },
  ].filter((it) => it.value > 0);

  // ── Grupo 2 (paralelo · 2do pago): costos de importación agrupados ──────
  const importTotal =
    snapNum(s, "crane") +
    snapNum(s, "transport") +
    snapNum(s, "logistics_commission") +
    snapNum(s, "entry_docs");

  const importItems: QuoteLineItem[] =
    importTotal > 0
      ? [
          {
            label: "COSTOS DE IMPORTACIÓN",
            value: importTotal,
            description:
              "costo de importación China, Grúa, Transp. comisión y DOC de ingreso",
          },
        ]
      : [];

  // ── Grupo 3 (oficial · póliza) ─────────────────────────────────────────
  const policyUsd = snapNum(s, "policy_usd");
  const policyItems: QuoteLineItem[] =
    policyUsd > 0
      ? [
          {
            label: "PÓLIZA",
            value: policyUsd,
            description: "Costo de la Póliza y gastos aduaneros",
          },
        ]
      : [];

  const groups: QuoteGroup[] = [
    ...(firstItems.length > 0
      ? [
          {
            items: firstItems,
            tipoCambio: "Paralelo",
            rate: tcParalelo,
            plazo: "1er pago",
            accent: "parallel" as const,
            defaultValueAccent: "green" as const,
          },
        ]
      : []),
    ...(importItems.length > 0
      ? [
          {
            items: importItems,
            tipoCambio: "Paralelo",
            rate: tcParalelo,
            plazo: "2do pago",
            accent: "parallel" as const,
            defaultValueAccent: "green" as const,
          },
        ]
      : []),
    ...(policyItems.length > 0
      ? [
          {
            items: policyItems,
            tipoCambio: "Oficial",
            rate: tcOficial,
            plazo: "3½ a 4 meses",
            accent: "official" as const,
            defaultValueAccent: "green" as const,
          },
        ]
      : []),
  ];

  return {
    quoteId: params.quoteId,
    date: params.date,
    category: "COTIZACIÓN ELECTRICOS CHINA",
    title: params.title,
    asesor: params.asesor,
    groups,
    totalUsd,
    totalBob,
    exchangeMode: params.exchangeMode,
    showBob: params.showBob,
    hideCurrency: params.hideCurrency,
    totalNote: "Todo con papeles, fuera de Aduana Nacional CBBA",
    disclaimer:
      "Nota: Está es una cotización referencial. Los valores deben ajustarse según el tipo de cambio del día que se realicen los pagos.",
    garantiaLabel: "TOTAL EN DÓLARES:",
    garantiaValue: Math.round(totalUsd),
  };
}
