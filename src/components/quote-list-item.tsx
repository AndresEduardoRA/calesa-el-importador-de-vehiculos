"use client"

import { Car, User2 } from "lucide-react";
import { Card } from "@/components/ui";
import { fmtUsd, fmtBob, relativeTime } from "@/lib/utils";
import { QuoteDownloadButton } from "@/components/quote-download-button";
import type { QuoteExportData } from "@/components/quote-export-card";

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
  vehicle: { id: string; name: string; lot: string; year: number | null; image_url: string | null } | null;
  lead: { id: string; full_name: string } | null;
  creator: { handle: string | null; full_name: string } | null;
};

export function QuoteListItem({ quote }: { quote: QuoteWithLinks }) {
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
  console.log("QuoteListItem exportData:", exportData);
  return (
    <Card className="flex flex-wrap items-center justify-between gap-4 p-4">
      {/* Left: vehicle + lead info */}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-3">
          {quote.vehicle ? (
            <div className="flex items-center gap-1.5 min-w-0">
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

      {/* Right: totals + download */}
      <div className="flex items-center gap-4 shrink-0">
        <div className="text-right">
          <p className="text-sm font-semibold tabular-nums">
            {fmtUsd(quote.computed_total_usd)}
          </p>
          <p className="text-xs text-(--color-ink-soft) tabular-nums">
            {fmtBob(quote.computed_total_bob)}
          </p>
        </div>
        <QuoteDownloadButton data={exportData} />
      </div>
    </Card>
  );
}
