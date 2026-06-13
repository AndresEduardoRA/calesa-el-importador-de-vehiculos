import { fmtUsd } from "@/lib/utils";
import { XCell } from "./XCell";
import type { WizardSectionProps } from "./wizard-view-types";

interface TaxesSectionProps extends WizardSectionProps {
  onShowTax: () => void;
}

export function TaxesSection({
  state,
  update,
  defaults,
  computed,
  onShowTax,
}: TaxesSectionProps) {
  // IVA e ICE comparten la misma base (CIF + GA).
  const taxBaseAfterGa = computed.computed_cif + computed.computed_tax_ga;

  return (
    <div className="mt-6">
      <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
        Impuestos bolivianos
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <XCell
          label="GA %"
          value={state.ga_percent}
          onChange={(v) => update({ ga_percent: v })}
          defaultValue={defaults.ga_percent}
          format="pct"
          inputStep={0.001}
          formulaValue={computed.computed_tax_ga}
          onFormulaChange={(v) =>
            update({
              ga_percent:
                computed.computed_cif > 0
                  ? v / computed.computed_cif
                  : state.ga_percent,
            })
          }
          formulaFormat="usd"
          formulaHint="Editar monto GA en USD (recalcula el %)"
          onHelp={onShowTax}
        />
        <XCell
          label="IVA %"
          value={state.iva_percent}
          onChange={(v) => update({ iva_percent: v })}
          defaultValue={defaults.iva_percent}
          format="pct"
          inputStep={0.001}
          formulaValue={computed.computed_tax_iva}
          onFormulaChange={(v) =>
            update({
              iva_percent:
                taxBaseAfterGa > 0 ? v / taxBaseAfterGa : state.iva_percent,
            })
          }
          formulaFormat="usd"
          formulaHint="Editar monto IVA en USD (recalcula el %)"
          onHelp={onShowTax}
        />
        <XCell
          label="ICE %"
          value={state.ice_percent}
          onChange={(v) => update({ ice_percent: v })}
          defaultValue={defaults.ice_percent}
          format="pct"
          color="green"
          inputStep={0.001}
          formulaValue={computed.computed_tax_ice}
          onFormulaChange={(v) =>
            update({
              ice_percent:
                taxBaseAfterGa > 0 ? v / taxBaseAfterGa : state.ice_percent,
            })
          }
          formulaFormat="usd"
          formulaHint="Editar monto ICE en USD (recalcula el %)"
          onHelp={onShowTax}
        />
      </div>

      <div className="mt-2 grid grid-cols-3 gap-2 rounded bg-(--color-surface-2) px-3 py-2 text-xs text-(--color-ink-soft)">
        <span>
          GA:{" "}
          <span className="font-mono">{fmtUsd(computed.computed_tax_ga)}</span>
        </span>
        <span>
          ICE:{" "}
          <span className="font-mono">{fmtUsd(computed.computed_tax_ice)}</span>
        </span>
        <span>
          IVA:{" "}
          <span className="font-mono">{fmtUsd(computed.computed_tax_iva)}</span>
        </span>
      </div>
    </div>
  );
}
