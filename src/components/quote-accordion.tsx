"use client";

import { useState } from "react";
import Link from "next/link";
import { Car, User2, ChevronDown, ChevronUp, Copy } from "lucide-react";
import { fmtUsd, fmtBob, relativeTime } from "@/lib/utils";
import { QuoteDownloadButton } from "@/components/quote-download-button";
import type { QuoteWithLinks } from "@/components/quote-list-item";
import type { QuoteExportData } from "@/components/quote-export-card";

export function QuoteAccordionItem({ quote }: { quote: QuoteWithLinks }) {
  const [open, setOpen] = useState(false);

  const params = new URLSearchParams({
    auction: String(quote.auction),
    fob_or_msrp: String(quote.fob_or_msrp),
    crane: String(quote.crane),
    transport: String(quote.transport),
    commission: String(quote.commission),
    documentation: String(quote.documentation),
    hybrid_export_cost: String(quote.hybrid_export_cost),
    blue_dollar: String(quote.blue_dollar),
    official_dollar: String(quote.official_dollar),
  });
  if (quote.vehicle?.id) params.set("vehicle_id", quote.vehicle.id);
  if (quote.lead?.id) params.set("lead_id", quote.lead.id);

  const exportData: QuoteExportData = {
    quoteId: quote.id,
    createdAt: quote.created_at,
    createdByHandle: quote.creator?.handle ?? null,
    createdByName: quote.creator?.full_name ?? null,
    vehicle: quote.vehicle
      ? { name: quote.vehicle.name, lot: quote.vehicle.lot, year: quote.vehicle.year, image_url: quote.vehicle.image_url }
      : null,
    lead: quote.lead ? { full_name: quote.lead.full_name } : null,
    auction: quote.auction,
    fob_or_msrp: quote.fob_or_msrp,
    crane: quote.crane,
    transport: quote.transport,
    commission: quote.commission,
    documentation: quote.documentation,
    hybrid_export_cost: quote.hybrid_export_cost,
    blue_dollar: quote.blue_dollar,
    official_dollar: quote.official_dollar,
    computed_fees: quote.computed_fees,
    computed_transfer_usa: quote.computed_transfer_usa,
    computed_cif: quote.computed_cif,
    computed_tax_ga: quote.computed_tax_ga,
    computed_tax_iva: quote.computed_tax_iva,
    computed_tax_ice: quote.computed_tax_ice,
    computed_tax_total: quote.computed_tax_total,
    computed_policy: quote.computed_policy,
    computed_total_usd: quote.computed_total_usd,
    computed_total_bob: quote.computed_total_bob,
    computed_total_usd_blue: quote.computed_total_usd_blue,
  };

  const inputRows: [string, string][] = [
    ["Subasta", fmtUsd(quote.auction)],
    ["FOB / MSRP", fmtUsd(quote.fob_or_msrp)],
    ["Grúa", fmtUsd(quote.crane)],
    ["Transporte USA", fmtUsd(quote.transport)],
    ["Comisión", fmtUsd(quote.commission)],
    ["Documentación", fmtUsd(quote.documentation)],
    ...(quote.hybrid_export_cost > 0
      ? [["Exportación híbrido", fmtUsd(quote.hybrid_export_cost)] as [string, string]]
      : []),
  ];

  const computedRows: { label: string; value: string; separator?: boolean }[] = [
    { label: "Fees subasta", value: fmtUsd(quote.computed_fees) },
    { label: "Transferencia/título", value: fmtUsd(quote.computed_transfer_usa) },
    { label: "CIF (base imponible)", value: fmtUsd(quote.computed_cif), separator: true },
    { label: "GA arancelario", value: fmtUsd(quote.computed_tax_ga) },
    { label: "ICE", value: fmtUsd(quote.computed_tax_ice) },
    { label: "IVA importación", value: fmtUsd(quote.computed_tax_iva) },
    { label: "Impuestos total", value: fmtUsd(quote.computed_tax_total), separator: true },
    { label: "Despacho / póliza", value: fmtUsd(quote.computed_policy) },
  ];

  return (
    <div className="card overflow-hidden">
      {/* ── Header ── */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-4 p-4 text-left transition-colors hover:bg-(--color-surface-2)"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            {quote.vehicle ? (
              <div className="flex min-w-0 items-center gap-1.5">
                <Car size={14} className="shrink-0 text-(--color-ink-faint)" />
                <span className="truncate font-semibold">{quote.vehicle.name}</span>
                {quote.vehicle.year && (
                  <span className="badge shrink-0">{quote.vehicle.year}</span>
                )}
              </div>
            ) : (
              <span className="text-sm text-(--color-ink-faint) italic">Sin vehículo</span>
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

        <div className="shrink-0 text-right">
          <p className="text-sm font-semibold tabular-nums">
            {fmtUsd(quote.computed_total_usd)}
          </p>
          <p className="text-xs text-(--color-ink-soft) tabular-nums">
            {fmtBob(quote.computed_total_bob)}
          </p>
        </div>

        <div className="shrink-0 text-(--color-ink-faint)">
          {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </div>
      </button>

      {/* ── Body ── */}
      {open && (
        <div className="space-y-4 border-t border-(--color-line) p-4">
          <div className="grid gap-6 sm:grid-cols-2">
            {/* Inputs */}
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                Datos ingresados
              </h3>
              <dl className="space-y-1.5">
                {inputRows.map(([label, value]) => (
                  <div
                    key={label}
                    className="flex items-baseline justify-between gap-4 text-sm"
                  >
                    <dt className="text-(--color-ink-soft)">{label}</dt>
                    <dd className="tabular-nums font-medium">{value}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-3 flex gap-4 text-xs text-(--color-ink-faint)">
                <span>Oficial: {quote.official_dollar} BOB/USD</span>
                <span>Paralelo: {quote.blue_dollar} BOB/USD</span>
              </div>
            </div>

            {/* Computed */}
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                Costos calculados
              </h3>
              <dl className="space-y-1.5">
                {computedRows.map((r) => (
                  <div
                    key={r.label}
                    className={`flex items-baseline justify-between gap-4 text-sm ${
                      r.separator ? "border-t border-(--color-line) pt-1.5 font-medium" : ""
                    }`}
                  >
                    <dt className="text-(--color-ink-soft)">{r.label}</dt>
                    <dd className="tabular-nums">{r.value}</dd>
                  </div>
                ))}
              </dl>

              {/* Total block */}
              <div className="mt-3 rounded-xl bg-(--color-ink) p-4 text-(--color-paper)">
                <p className="text-xs opacity-60">Costo total estimado</p>
                <p className="mt-0.5 text-2xl font-bold tabular-nums">
                  {fmtUsd(quote.computed_total_usd)}
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <p className="opacity-60">En Bs (oficial)</p>
                    <p className="font-semibold tabular-nums">
                      {fmtBob(quote.computed_total_bob)}
                    </p>
                  </div>
                  <div>
                    <p className="opacity-60">USD paralelo</p>
                    <p className="font-semibold tabular-nums">
                      {fmtUsd(quote.computed_total_usd_blue)}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Creator / lot */}
          {(quote.creator || quote.vehicle?.lot) && (
            <p className="text-xs text-(--color-ink-faint)">
              {quote.creator?.full_name && (
                <>
                  Por {quote.creator.full_name}
                  {quote.creator.handle ? ` · @${quote.creator.handle}` : ""}
                </>
              )}
              {quote.vehicle?.lot && <> · Lote {quote.vehicle.lot}</>}
            </p>
          )}

          {/* Actions */}
          <div className="flex flex-wrap items-center gap-2 border-t border-(--color-line) pt-3">
            <Link
              href={`/cotizaciones/nuevo?${params.toString()}`}
              className="btn btn-copper btn-sm"
            >
              <Copy size={13} /> Cotizar de nuevo
            </Link>
            <QuoteDownloadButton data={exportData} />
          </div>
        </div>
      )}
    </div>
  );
}
