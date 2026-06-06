"use client";

import { fmtUsd } from "@/lib/utils";
import type { computeQuote } from "@/lib/quote";
import type { WizardDefaults, WizardState } from "./types";
import { XCell } from "./XCell";

export function Step2Auction({
  state,
  computed,
  defaults,
  onUpdate,
}: {
  state: WizardState;
  computed: ReturnType<typeof computeQuote>;
  defaults: WizardDefaults;
  onUpdate: (u: Partial<WizardState>) => void;
}) {
  const fees = computed.computed_fees;
  const transfer = computed.computed_transfer_usa;

  return (
    <div className="card p-5">
      <h2 className="mb-1 font-semibold">Remate, fees y transferencia</h2>
      <p className="mb-4 text-xs text-(--color-ink-faint)">
        Clic edita el resultado · Doble clic en calculados edita el %
      </p>

      <div className="divide-y divide-(--color-line) overflow-hidden rounded border border-(--color-line)">
        {/* Header */}
        <div className="grid grid-cols-[1fr_10rem] items-center gap-4 bg-(--color-surface-2) px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
          <span>Concepto</span>
          <span className="text-right">USD</span>
        </div>

        {/* Subasta */}
        <div className="grid grid-cols-[1fr_10rem] items-center gap-4 bg-amber-50 px-3 py-2 dark:bg-amber-900/20">
          <span className="text-sm">Precio subasta</span>
          <XCell value={state.auction} onChange={(v) => onUpdate({ auction: v })} color="yellow" />
        </div>

        {/* Fees */}
        <div className="grid grid-cols-[1fr_10rem] items-center gap-4 bg-amber-50 px-3 py-2 dark:bg-amber-900/20">
          <span className="text-sm">
            Fees{" "}
            <span className="text-xs text-(--color-ink-faint)">
              ({(state.fees_percent * 100).toFixed(2)}%)
            </span>
          </span>
          <XCell
            value={fees}
            onChange={(v) =>
              onUpdate({ fees_percent: state.auction > 0 ? v / state.auction : state.fees_percent })
            }
            defaultValue={state.auction * defaults.fees_percent}
            formulaValue={state.fees_percent}
            onFormulaChange={(v) => onUpdate({ fees_percent: v })}
            formulaHint={`${(state.fees_percent * 100).toFixed(2)}% de la subasta`}
            color="yellow"
          />
        </div>

        {/* Transferencia */}
        <div className="grid grid-cols-[1fr_10rem] items-center gap-4 bg-amber-50 px-3 py-2 dark:bg-amber-900/20">
          <span className="text-sm">
            Transferencia{" "}
            <span className="text-xs text-(--color-ink-faint)">
              ({(state.transfer_percent * 100).toFixed(2)}%)
            </span>
          </span>
          <XCell
            value={transfer}
            onChange={(v) => {
              const base = state.auction + fees;
              onUpdate({ transfer_percent: base > 0 ? v / base : state.transfer_percent });
            }}
            defaultValue={(state.auction + fees) * defaults.transfer_percent}
            formulaValue={state.transfer_percent}
            onFormulaChange={(v) => onUpdate({ transfer_percent: v })}
            formulaHint={`${(state.transfer_percent * 100).toFixed(2)}% de (subasta + fees)`}
            color="yellow"
          />
        </div>

        {/* Subtotal */}
        <div className="grid grid-cols-[1fr_10rem] items-center gap-4 px-3 py-2 font-medium">
          <span className="text-sm text-(--color-ink-soft)">Subtotal remate</span>
          <span className="text-right font-mono text-sm">
            {fmtUsd(state.auction + fees + transfer)}
          </span>
        </div>
      </div>
    </div>
  );
}
