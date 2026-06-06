"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, RotateCcw } from "lucide-react";
import { fmtUsd } from "@/lib/utils";
import type { computeQuote } from "@/lib/quote";
import type { WizardDefaults, WizardState } from "./types";
import { XCell } from "./XCell";
import { DP_BY_YEAR } from "./const";

export function Step4CIF({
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
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const advancedModified =
    state.flete !== defaults.flete ||
    state.sure_percent !== defaults.sure_percent ||
    state.gto_pto !== defaults.gto_pto ||
    state.gto_garage !== defaults.gto_garage ||
    state.utility !== defaults.utility;

  function resetAdvanced() {
    onUpdate({
      flete: defaults.flete,
      sure_percent: defaults.sure_percent,
      gto_pto: defaults.gto_pto,
      gto_garage: defaults.gto_garage,
      utility: defaults.utility,
    });
  }

  return (
    <div className="space-y-4">
      <div className="card p-5">
        <h2 className="mb-4 font-semibold">Base imponible CIF</h2>
        <p className="mb-4 text-xs text-(--color-ink-faint)">
          CIF es la base sobre la que se calculan los aranceles bolivianos.
        </p>

        <div className="space-y-4">
          {/* FOB / MSRP */}
          <div>
            <label className="label">FOB / MSRP (USD)</label>
            <XCell value={state.fob_or_msrp} onChange={(v) => onUpdate({ fob_or_msrp: v })} color="yellow" />
          </div>

          {/* Factor DP */}
          <div>
            <div className="mb-1 flex items-baseline justify-between">
              <label className="label">Factor DP de gasolina</label>
              <span className="text-xs text-(--color-ink-faint)">
                FOB base: {fmtUsd(computed.breakdown.fob_base)}
              </span>
            </div>
            <XCell
              value={state.gasoline_dp_factor}
              onChange={(v) => onUpdate({ gasoline_dp_factor: v })}
              defaultValue={defaults.gasoline_dp_factor}
              format="raw"
              inputStep={0.01}
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {DP_BY_YEAR.map(({ year, factor }) => (
                <button
                  key={year}
                  type="button"
                  onClick={() => onUpdate({ gasoline_dp_factor: factor })}
                  className={`rounded border px-2 py-0.5 text-xs transition-colors ${
                    state.gasoline_dp_factor === factor
                      ? "border-(--color-copper) bg-(--color-copper)/10 text-(--color-copper)"
                      : "border-(--color-line) hover:border-(--color-copper)/50"
                  }`}
                  title={`Factor ${factor} · año ${year}`}
                >
                  {year}
                </button>
              ))}
            </div>
          </div>

          {/* CIF result */}
          <div className="flex items-center justify-between rounded border border-(--color-line) bg-(--color-surface-2) px-3 py-2">
            <span className="text-sm text-(--color-ink-soft)">CIF (base imponible)</span>
            <span className="font-mono text-sm font-medium">{fmtUsd(computed.computed_cif)}</span>
          </div>
        </div>
      </div>

      {/* Advanced */}
      <div className="card overflow-hidden">
        <button
          type="button"
          onClick={() => setAdvancedOpen((v) => !v)}
          className="flex w-full items-center justify-between p-4 text-left"
        >
          <span className="flex items-center gap-2 text-sm font-semibold">
            Configuración avanzada
            {advancedModified && (
              <span className="badge badge-copper text-xs">modificada</span>
            )}
          </span>
          {advancedOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </button>

        {advancedOpen && (
          <div className="space-y-5 border-t border-(--color-line) p-4">
            <p className="text-xs text-(--color-ink-faint)">
              Valores derivados de Configuración. Modifícalos solo para esta cotización.
            </p>

            <div>
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                Componentes CIF
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  { k: "flete" as const, label: "Flete marítimo (USD)", def: defaults.flete },
                  { k: "sure_percent" as const, label: "% Seguro", def: defaults.sure_percent, fmt: "pct" as const, step: 0.001 },
                  { k: "gto_pto" as const, label: "Gastos PTO (USD)", def: defaults.gto_pto },
                  { k: "gto_garage" as const, label: "Gastos garaje (USD)", def: defaults.gto_garage },
                  { k: "utility" as const, label: "Utilidad (USD)", def: defaults.utility },
                ].map(({ k, label, def, fmt, step }) => (
                  <div key={k}>
                    <label className="label">{label}</label>
                    <XCell
                      value={state[k] as number}
                      onChange={(v) => onUpdate({ [k]: v } as Partial<WizardState>)}
                      defaultValue={def}
                      format={fmt ?? "usd"}
                      inputStep={step ?? 1}
                    />
                  </div>
                ))}
              </div>
            </div>

            {advancedModified && (
              <button
                type="button"
                onClick={resetAdvanced}
                className="btn btn-ghost btn-sm gap-1.5"
              >
                <RotateCcw size={12} />
                Restablecer valores
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
