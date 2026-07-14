import { ChevronDown } from "lucide-react";
import { fmtUsd, fmtBob } from "@/lib/utils";
import type { QuoteWithLinks } from "@/features/cotizaciones/list/components/quote-list-item";
import { BreakdownRow, SectionLabel } from "./parts";
import { snapNum, fmtRate, fmtPct } from "./utils";

export function QuoteBreakdown({
  quote,
  isChina,
}: {
  quote: QuoteWithLinks;
  isChina: boolean;
}) {
  const snap = quote.constants_snapshot;
  const cs = quote.china_snapshot;
  const csNum = (k: string) => snapNum(cs, k) ?? 0;
  const participationGuarantee = quote.participation_guarantee ?? 0;

  return (
    <details className="group space-y-4">
      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        {/* Hero total (resumen del acordeón) */}
        <div className="relative rounded-xl border border-(--color-line) bg-(--color-surface-2) p-4">
        <p className="text-[11px] uppercase tracking-wide text-(--color-ink-soft)">
          Total estimado
        </p>
        <p className="mt-1 text-3xl font-bold tabular-nums">
          {fmtBob(quote.computed_total_bob)}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-0.5 text-sm">
          <span className="tabular-nums">
            <span className="font-semibold">
              {fmtUsd(quote.computed_total_usd_blue)}
            </span>{" "}
            <span className="text-(--color-ink-soft)">blue</span>
          </span>
          <span className="tabular-nums">
            <span className="font-semibold">
              {fmtUsd(quote.computed_total_usd)}
            </span>{" "}
            <span className="text-(--color-ink-soft)">oficial</span>
          </span>
        </div>
        <p className="mt-1.5 text-[11px] text-(--color-ink-faint)">
          TC blue{" "}
          {fmtRate(isChina ? snapNum(cs, "tc_paralelo") : quote.blue_dollar)} ·
          TC oficial{" "}
          {fmtRate(isChina ? snapNum(cs, "tc_oficial") : quote.official_dollar)}
        </p>
          <ChevronDown
            size={18}
            className="absolute right-4 top-4 text-(--color-ink-faint) transition-transform group-open:rotate-180"
          />
        </div>
      </summary>

      {/* Breakdown */}
      <div className="space-y-4">
      {isChina ? (
        <div className="space-y-3">
          <SectionLabel>Tipo de cambio paralelo</SectionLabel>
          <div className="space-y-1.5">
            {csNum("purchase_china") > 0 && (
              <BreakdownRow
                label="Compra en China"
                value={fmtUsd(csNum("purchase_china"))}
              />
            )}
            {csNum("export_docs") > 0 && (
              <BreakdownRow
                label="Documentos de exportación"
                value={fmtUsd(csNum("export_docs"))}
              />
            )}
            {csNum("transfer") > 0 && (
              <BreakdownRow
                label="Transferencia"
                value={fmtUsd(csNum("transfer"))}
              />
            )}
            {csNum("crane") > 0 && (
              <BreakdownRow label="Grúa" value={fmtUsd(csNum("crane"))} />
            )}
            {csNum("transport") > 0 && (
              <BreakdownRow
                label="Transporte"
                value={fmtUsd(csNum("transport"))}
              />
            )}
            {csNum("logistics_commission") > 0 && (
              <BreakdownRow
                label="Comisión logística"
                value={fmtUsd(csNum("logistics_commission"))}
              />
            )}
            {csNum("entry_docs") > 0 && (
              <BreakdownRow
                label="Documentos de ingreso"
                value={fmtUsd(csNum("entry_docs"))}
              />
            )}
          </div>

          {csNum("policy_usd") > 0 && (
            <>
              <SectionLabel>Tipo de cambio oficial</SectionLabel>
              <div className="space-y-1.5">
                <BreakdownRow
                  label="Póliza y aduana"
                  value={fmtUsd(csNum("policy_usd"))}
                />
              </div>
            </>
          )}

          <div className="flex items-baseline justify-between gap-3 border-t border-(--color-line) pt-2">
            <span className="text-sm font-semibold">Total USD</span>
            <span className="text-base font-bold tabular-nums">
              {fmtUsd(quote.computed_total_usd)}
            </span>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <SectionLabel>En origen (USA)</SectionLabel>
          <div className="space-y-1.5">
            <BreakdownRow label="Remate" value={fmtUsd(quote.auction)} />
            {quote.crane > 0 && (
              <BreakdownRow label="Grúa" value={fmtUsd(quote.crane)} />
            )}
            {quote.transport > 0 && (
              <BreakdownRow
                label="Transporte"
                value={fmtUsd(quote.transport)}
              />
            )}
            {quote.commission > 0 && (
              <BreakdownRow
                label="Comisión"
                value={fmtUsd(quote.commission)}
              />
            )}
            {quote.documentation > 0 && (
              <BreakdownRow
                label="Documentación"
                value={fmtUsd(quote.documentation)}
              />
            )}
            {quote.hybrid_export_cost > 0 && (
              <BreakdownRow
                label="Exportación híbrido"
                value={fmtUsd(quote.hybrid_export_cost)}
              />
            )}
            <BreakdownRow
              label={`Fees${fmtPct(quote.fees_percent)}`}
              value={fmtUsd(quote.computed_fees)}
            />
            <BreakdownRow
              label={`Transferencia${fmtPct(quote.transfer_percent)}`}
              value={fmtUsd(quote.computed_transfer_usa)}
            />
          </div>

          <div className="rounded-md bg-(--color-surface-2) px-3 py-2">
            <BreakdownRow
              label="Base imponible (CIF)"
              value={fmtUsd(quote.computed_cif)}
              strong
              accent
            />
          </div>

          <SectionLabel>Impuestos</SectionLabel>
          <div className="space-y-1.5">
            <BreakdownRow
              label={`GA${fmtPct(snapNum(snap, "ga_percent"))}`}
              value={fmtUsd(quote.computed_tax_ga)}
            />
            <BreakdownRow
              label={`ICE${fmtPct(snapNum(snap, "ice_percent"))}`}
              value={fmtUsd(quote.computed_tax_ice)}
            />
            <BreakdownRow
              label={`IVA${fmtPct(snapNum(snap, "iva_percent"))}`}
              value={fmtUsd(quote.computed_tax_iva)}
            />
            <div className="border-t border-(--color-line) pt-1.5">
              <BreakdownRow
                label="Total impuestos"
                value={fmtUsd(quote.computed_tax_total)}
                strong
                accent
              />
            </div>
          </div>

          <SectionLabel>Otros</SectionLabel>
          <div className="space-y-1.5">
            <BreakdownRow
              label="Póliza y despacho"
              value={fmtUsd(quote.computed_policy)}
            />
          </div>

          <div className="flex items-baseline justify-between gap-3 border-t border-(--color-line) pt-2">
            <span className="text-sm font-semibold">Total USD</span>
            <span className="text-base font-bold tabular-nums">
              {fmtUsd(quote.computed_total_usd)}
            </span>
          </div>

          {participationGuarantee > 0 && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2 dark:border-amber-500/30 dark:bg-amber-900/20">
              <div>
                <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
                  Garantía de participación
                </p>
                <p className="text-[11px] text-amber-700/80 dark:text-amber-400/70">
                  Reembolsable · no incluida en el total
                </p>
              </div>
              <span className="font-semibold tabular-nums text-amber-800 dark:text-amber-300">
                {fmtUsd(participationGuarantee)}
              </span>
            </div>
          )}
        </div>
      )}
      </div>
    </details>
  );
}
