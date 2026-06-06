"use client";

import { fmtUsd, fmtBob } from "@/lib/utils";
import type { computeQuote } from "@/lib/quote";
import type { WizardDefaults, WizardState } from "./types";
import { XCell } from "./XCell";

export function Step5Exchange({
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
  const taxesAndPolicy = computed.computed_tax_total + computed.computed_policy;

  return (
    <div className="space-y-4">
      {/* Tipo de cambio */}
      <div className="card p-5">
        <h2 className="mb-4 font-semibold">Tipo de cambio</h2>
        <div className="divide-y divide-(--color-line) overflow-hidden rounded border border-(--color-line)">
          <div className="grid grid-cols-[1fr_10rem] items-center gap-4 bg-(--color-surface-2) px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
            <span>Cambio</span>
            <span className="text-right">BOB / USD</span>
          </div>
          {([
            { k: "official_dollar" as const, label: "Dólar oficial", def: defaults.official_dollar },
            { k: "blue_dollar" as const, label: "Dólar paralelo", def: defaults.blue_dollar },
          ]).map(({ k, label, def }) => (
            <div key={k} className="grid grid-cols-[1fr_10rem] items-center gap-4 bg-amber-50 px-3 py-2 dark:bg-amber-900/20">
              <span className="text-sm">{label}</span>
              <XCell
                value={state[k]}
                onChange={(v) => onUpdate({ [k]: v })}
                defaultValue={def}
                format="raw"
                inputStep={0.01}
                color="yellow"
              />
            </div>
          ))}
        </div>
      </div>

      {/* Impuestos */}
      <div className="card p-5">
        <h2 className="mb-4 font-semibold">Impuestos (sobre CIF {fmtUsd(computed.computed_cif)})</h2>
        <div className="divide-y divide-(--color-line) overflow-hidden rounded border border-(--color-line)">
          <div className="grid grid-cols-[1fr_7rem_8rem] items-center gap-3 bg-(--color-surface-2) px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
            <span>Impuesto</span>
            <span className="text-right">Tasa</span>
            <span className="text-right">Monto (USD)</span>
          </div>
          {([
            { k: "ga_percent" as const, label: "GA (Gravamen)", def: defaults.ga_percent, amount: computed.computed_tax_ga },
            { k: "ice_percent" as const, label: "ICE", def: defaults.ice_percent, amount: computed.computed_tax_ice },
            { k: "iva_percent" as const, label: "IVA importación", def: defaults.iva_percent, amount: computed.computed_tax_iva },
          ]).map(({ k, label, def, amount }) => (
            <div key={k} className="grid grid-cols-[1fr_7rem_8rem] items-center gap-3 px-3 py-2">
              <span className="text-sm">{label}</span>
              <XCell
                value={state[k]}
                onChange={(v) => onUpdate({ [k]: v })}
                defaultValue={def}
                format="pct"
                inputStep={0.001}
              />
              <span className="text-right font-mono text-sm">{fmtUsd(amount)}</span>
            </div>
          ))}
          <div className="grid grid-cols-[1fr_7rem_8rem] items-center gap-3 px-3 py-2 font-medium">
            <span className="text-sm text-(--color-ink-soft)">Total impuestos</span>
            <div />
            <span className="text-right font-mono text-sm">{fmtUsd(computed.computed_tax_total)}</span>
          </div>
        </div>
      </div>

      {/* Póliza */}
      <div className="card p-5">
        <h2 className="mb-4 font-semibold">Póliza / despacho</h2>
        <div className="divide-y divide-(--color-line) overflow-hidden rounded border border-(--color-line)">
          <div className="grid grid-cols-[1fr_10rem] items-center gap-4 bg-(--color-surface-2) px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
            <span>Concepto</span>
            <span className="text-right">USD</span>
          </div>
          {([
            { k: "policy_garage_invoice" as const, label: "Factura garaje", def: defaults.policy_garage_invoice },
            { k: "policy_agencia" as const, label: "Agencia", def: defaults.policy_agencia },
            { k: "policy_gas_and_sao" as const, label: "Gas y SAO", def: defaults.policy_gas_and_sao },
            { k: "policy_sales_invoice" as const, label: "Factura ventas", def: defaults.policy_sales_invoice },
            { k: "policy_storage" as const, label: "Almacenaje", def: defaults.policy_storage },
          ]).map(({ k, label, def }) => (
            <div key={k} className="grid grid-cols-[1fr_10rem] items-center gap-4 px-3 py-2">
              <span className="text-sm">{label}</span>
              <XCell
                value={state[k]}
                onChange={(v) => onUpdate({ [k]: v })}
                defaultValue={def}
              />
            </div>
          ))}
          <div className="grid grid-cols-[1fr_10rem] items-center gap-4 px-3 py-2 font-medium">
            <span className="text-sm text-(--color-ink-soft)">Total póliza</span>
            <span className="text-right font-mono text-sm">{fmtUsd(computed.computed_policy)}</span>
          </div>
        </div>
      </div>

      {/* Resumen */}
      <div className="card p-5 space-y-3">
        <h2 className="font-semibold">Resumen de impuestos y póliza</h2>
        <div className="space-y-1.5 text-sm">
          <div className="flex justify-between">
            <span className="text-(--color-ink-soft)">Total impuestos</span>
            <span className="tabular">{fmtUsd(computed.computed_tax_total)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-(--color-ink-soft)">Total póliza / despacho</span>
            <span className="tabular">{fmtUsd(computed.computed_policy)}</span>
          </div>
          <div className="flex justify-between border-t border-(--color-line) pt-1.5 font-semibold">
            <span>Impuestos + Póliza</span>
            <span className="tabular">{fmtUsd(taxesAndPolicy)}</span>
          </div>
        </div>

        <div className="rounded-lg bg-(--color-surface-2) p-3 space-y-1 text-sm">
          <div className="flex justify-between">
            <span className="text-(--color-ink-soft)">Total estimado (USD)</span>
            <span className="tabular font-semibold">{fmtUsd(computed.computed_total_usd)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-(--color-ink-soft)">En Bs (oficial)</span>
            <span className="tabular font-semibold">{fmtBob(computed.computed_total_bob)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-(--color-ink-soft)">USD (paralelo)</span>
            <span className="tabular font-semibold">{fmtUsd(computed.computed_total_usd_blue)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
