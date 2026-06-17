"use client";

import { Car, User2 } from "lucide-react";
import { Card } from "@/components/ui";
import { fmtUsd, fmtBob, relativeTime } from "@/lib/utils";
import { QuoteDownloadButton } from "@/components/quote-download-button";
import type {
  QuoteExportData,
  QuoteGroup,
  QuoteLineItem,
} from "@/components/quote-export-card";

export type QuoteWithLinks = {
  id: string;
  created_at: string;
  created_by: string;
  auction: number;
  fob_or_msrp: number;
  crane: number;
  transport: number;
  commission: number;
  documentation: number;
  hybrid_export_cost: number;
  blue_dollar: number;
  official_dollar: number;
  fees_percent: number;
  transfer_percent: number;
  computed_fees: number | null;
  computed_transfer_usa: number | null;
  computed_cif: number | null;
  computed_tax_ga: number | null;
  computed_tax_iva: number | null;
  computed_tax_ice: number | null;
  computed_tax_total: number | null;
  computed_policy: number | null;
  computed_total_usd: number | null;
  computed_total_bob: number | null;
  computed_total_usd_blue: number | null;
  constants_snapshot: Record<string, unknown> | null;
  status: string;
  kind: string;
  reference_url: string | null;
  title: string | null;
  invoice_number: string | null;
  invoice_url: string | null;
  invoice_amount_usd: number | null;
  invoice_date: string | null;
  vehicle: {
    id: string;
    name: string;
    lot: string;
    year: number | null;
    image_url: string | null;
    source_url: string | null;
    auction_date: string | null;
    // Technical details (optional — only present when query fetches them)
    color?: string | null;
    mileage?: number | null;
    transmission?: string | null;
    engine_type?: string | null;
    cylinders?: string | null;
    drivetrain?: string | null;
    fuel_type?: string | null;
    primary_damage?: string | null;
    secondary_damage?: string | null;
    has_key?: boolean | null;
    run_and_drive?: boolean | null;
    title_code?: string | null;
  } | null;
  lead: { id: string; full_name: string } | null;
  creator: { handle: string | null; full_name: string } | null;
};

// ─── helpers ──────────────────────────────────────────────────────────────
function snapStr(
  snap: Record<string, unknown> | null,
  key: string,
): string | undefined {
  const v = snap?.[key];
  return typeof v === "string" ? v : undefined;
}

const CATEGORIES: Record<string, string> = {
  auto: "COTIZACIÓN AUTOS",
  moto: "COTIZACIÓN MOTOS",
  hybrid: "COTIZACIÓN HÍBRIDOS Y ELÉCTRICOS",
  usa_chile: "COTIZACIÓN USA - CHILE",
};

/** Convierte un QuoteWithLinks al formato que necesita QuoteExportCard. */
export function buildExportData(quote: QuoteWithLinks): QuoteExportData {
  const snap = quote.constants_snapshot;
  const vehicleType = snapStr(snap, "vehicle_type");
  const showPolicy = vehicleType !== "usa_chile";
  const showDoc = vehicleType === "auto" || vehicleType === "hybrid";
  const showHybrid = vehicleType === "hybrid";

  const category = vehicleType
    ? (CATEGORIES[vehicleType] ?? "COTIZACIÓN")
    : "COTIZACIÓN";
  const title = (quote.title ?? quote.vehicle?.name)?.toUpperCase() ?? "COTIZACIÓN PERSONALIZADA";
  const asesor = quote.creator?.full_name ?? quote.creator?.handle ?? "—";
  const date = new Date(quote.created_at).toLocaleDateString("es-BO", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const isFinal = quote.kind === "final";

  // Grupo 1 — costos de subasta (dólar paralelo, 2 días)
  const g1: QuoteLineItem[] = [
    {
      label: isFinal ? "Precio" : "Remate",
      value: quote.auction,
      description: isFinal
        ? "Costo adquirido en subasta Copart/IAAI"
        : "Probabilidad de compra en subasta",
    },
    ...((quote.computed_fees ?? 0) > 0
      ? [
          {
            label: "Fees / Tarifa USA",
            value: quote.computed_fees!,
            description: "Impuesto de Subasta USA",
          },
        ]
      : []),
    ...((quote.computed_transfer_usa ?? 0) > 0
      ? [
          {
            label: "Transferencia a USA",
            value: quote.computed_transfer_usa!,
            description: `Comisión ${(quote.transfer_percent * 100).toFixed(1)}%  (transferencia a USA)`,
          },
        ]
      : []),
  ];

  // Grupo 2 — logística USA (dólar paralelo, 7 días)
  const g2: QuoteLineItem[] = [
    ...(quote.crane > 0
      ? [
          {
            label: "Grúa",
            value: quote.crane,
            description: "Traslado al puerto (USA)",
          },
        ]
      : []),
    ...(showHybrid && quote.hybrid_export_cost > 0
      ? [
          {
            label: "Costo Export. Híbrido/Elect.",
            value: quote.hybrid_export_cost,
            description: "Trámite en USA",
          },
        ]
      : []),
    ...(quote.transport > 0
      ? [
          {
            label: "Transporte",
            value: quote.transport,
            description:
              vehicleType === "usa_chile"
                ? "USA - Chile"
                : "USA - Chile / Chile - Bolivia (Cbba)",
          },
        ]
      : []),
    ...(quote.commission > 0
      ? [
          {
            label: "Comisión",
            value: quote.commission,
            description: "Servicio de logística",
          },
        ]
      : []),
    ...(showDoc && quote.documentation > 0
      ? [
          {
            label: "Documentación de ingreso",
            value: quote.documentation,
            description: "Facturas y documentos de ingreso",
          },
        ]
      : []),
  ];

  // Grupo 3 — impuestos + póliza Bolivia (dólar oficial, 3½ a 4 meses)
  const g3: QuoteLineItem[] = [
    // ...((quote.computed_tax_ga ?? 0) > 0
    //   ? [{ label: "GA arancelario", value: quote.computed_tax_ga!, description: "Gravamen arancelario" }]
    //   : []),
    // ...((quote.computed_tax_ice ?? 0) > 0
    //   ? [{ label: "ICE", value: quote.computed_tax_ice!, description: "Impuesto al consumo específico" }]
    //   : []),
    // ...((quote.computed_tax_iva ?? 0) > 0
    //   ? [{ label: "IVA importación", value: quote.computed_tax_iva!, description: "IVA de importación" }]
    //   : []),
    ...(showPolicy && (quote.computed_policy ?? 0) > 0
      ? [
          {
            label: "Póliza",
            value:
              quote.computed_policy! +
              quote.computed_tax_ga! +
              quote.computed_tax_ice! +
              quote.computed_tax_iva!,
            description: "Costo de la Póliza (Nacionalización)",
            valueAccent: "orange" as const,
          },
        ]
      : []),
  ];

  const groups: QuoteGroup[] = [
    ...(g1.length > 0
      ? [
          {
            items: g1,
            tipoCambio: "Paralelo",
            rate: quote.blue_dollar,
            plazo: "2 días",
            accent: "parallel" as const,
            defaultValueAccent: "yellow" as const,
            exchangeColor: "yellow" as const,
            plazoColor: "yellow" as const,
          },
        ]
      : []),
    ...(g2.length > 0
      ? [
          {
            items: g2,
            tipoCambio: "Paralelo",
            rate: quote.blue_dollar,
            plazo: "7 días",
            accent: "parallel" as const,
            defaultValueAccent: "green" as const,
            exchangeColor: "green" as const,
            plazoColor: "green" as const,
          },
        ]
      : []),
    ...(g3.length > 0
      ? [
          {
            items: g3,
            tipoCambio: "Oficial",
            rate: quote.official_dollar,
            plazo: "3½ a 4 meses",
            accent: "official" as const,
            defaultValueAccent: "green" as const,
          },
        ]
      : []),
  ];

  return {
    quoteId: quote.id,
    // vehicleImageUrl: quote.vehicle?.image_url ?? null,
    date,
    category,
    title,
    asesor,
    groups,
    totalUsd: quote.computed_total_usd_blue ?? 0,
    totalBob: quote.computed_total_bob ?? 0,
    totalNote:
      vehicleType === "usa_chile"
        ? "No incluye reparación"
        : "Todo con papeles, fuera de Aduana Nacional (No incluye reparación)",
    disclaimer:
      "Nota: Cotización referencial. Los valores finales dependen del resultado de la subasta y el tipo de cambio del día.",
    garantiaLabel: "15% GARANTÍA PARA PARTICIPACIÓN:",
    garantiaValue: Math.round(quote.auction * 0.15),
  };
}

export function QuoteListItem({ quote }: { quote: QuoteWithLinks }) {
  return (
    <Card className="flex flex-wrap items-center justify-between gap-4 p-4">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-3">
          {(quote.title ?? quote.vehicle?.name) ? (
            <div className="flex items-center gap-1.5 min-w-0">
              <Car size={14} className="shrink-0 text-(--color-ink-faint)" />
              <span className="truncate font-semibold">
                {quote.title ?? quote.vehicle!.name}
              </span>
              {quote.vehicle?.year && (
                <span className="badge shrink-0">{quote.vehicle.year}</span>
              )}
            </div>
          ) : (
            <span className="text-sm text-(--color-ink-faint) italic">
              Sin título
            </span>
          )}
          {quote.lead && (
            <div className="flex items-center gap-1 text-sm text-(--color-ink-soft)">
              <User2 size={13} className="shrink-0" />
              <span className="truncate">{quote.lead.full_name}</span>
            </div>
          )}
        </div>
        <p className="mt-1 text-xs text-(--color-ink-faint)">
          {relativeTime(quote.created_at)}
        </p>
      </div>

      <div className="flex items-center gap-4 shrink-0">
        <div className="text-right">
          <p className="text-sm font-semibold tabular-nums">
            {fmtUsd(quote.computed_total_usd)}
          </p>
          <p className="text-xs text-(--color-ink-soft) tabular-nums">
            {fmtBob(quote.computed_total_bob)}
          </p>
        </div>
        <QuoteDownloadButton data={buildExportData(quote)} />
      </div>
    </Card>
  );
}
