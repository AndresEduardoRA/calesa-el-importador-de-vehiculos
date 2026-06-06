"use client";

import { X } from "lucide-react";
import { fmtUsd, fmtBob } from "@/lib/utils";
import type { computeQuote } from "@/lib/quote";
import type { WizardDefaults, WizardState } from "./types";
import { XCell } from "./XCell";

function SectionHeader({ label }: { label: string }) {
  return (
    <tr>
      <td
        colSpan={2}
        className="pb-0.5 pt-3 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)"
      >
        {label}
      </td>
    </tr>
  );
}

function EditRow({
  label,
  value,
  onChange,
  defaultValue,
  format,
  formulaValue,
  onFormulaChange,
  inputStep,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  defaultValue?: number;
  format?: "usd" | "pct" | "raw";
  formulaValue?: number;
  onFormulaChange?: (v: number) => void;
  inputStep?: number;
}) {
  return (
    <tr className="border-b border-(--color-line) last:border-0">
      <td className="py-1.5 pr-3 text-sm text-(--color-ink-soft)">{label}</td>
      <td className="py-1 w-44">
        <XCell
          value={value}
          onChange={onChange}
          defaultValue={defaultValue}
          format={format}
          formulaValue={formulaValue}
          onFormulaChange={onFormulaChange}
          inputStep={inputStep}
        />
      </td>
    </tr>
  );
}

function ReadRow({ label, value }: { label: string; value: number }) {
  return (
    <tr className="border-b border-(--color-line) last:border-0">
      <td className="py-1.5 pr-3 text-sm text-(--color-ink-soft)">{label}</td>
      <td className="py-1 w-44 px-3 text-right font-mono text-sm">{fmtUsd(value)}</td>
    </tr>
  );
}

export function PreviewModal({
  state,
  computed,
  defaults,
  onUpdate,
  onClose,
}: {
  state: WizardState;
  computed: ReturnType<typeof computeQuote>;
  defaults: WizardDefaults;
  onUpdate: (u: Partial<WizardState>) => void;
  onClose: () => void;
}) {
  const fees = computed.computed_fees;
  const transfer = computed.computed_transfer_usa;
  const showDoc = state.vehicleType === "auto" || state.vehicleType === "hybrid";
  const showHybrid = state.vehicleType === "hybrid";
  const taxesAndPolicy = computed.computed_tax_total + computed.computed_policy;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 pt-8">
      <div className="w-full max-w-xl rounded-xl border border-(--color-line) bg-(--color-paper) shadow-xl">
        <div className="flex items-center justify-between border-b border-(--color-line) p-4">
          <h2 className="font-semibold">Vista previa de la cotización</h2>
          <button onClick={onClose} className="btn btn-ghost btn-sm">
            <X size={14} />
          </button>
        </div>

        <div className="space-y-4 p-4 text-sm">
          <p className="text-xs text-(--color-ink-faint)">
            Clic edita resultado · Doble clic edita % · ↺ revierte al valor de Configuración
          </p>

          <table className="w-full">
            <tbody>
              <SectionHeader label="Remate (USA)" />
              <EditRow label="Subasta" value={state.auction} onChange={(v) => onUpdate({ auction: v })} />
              <EditRow
                label={`Fees (${(state.fees_percent * 100).toFixed(1)}%)`}
                value={fees}
                onChange={(v) => onUpdate({ fees_percent: state.auction > 0 ? v / state.auction : state.fees_percent })}
                defaultValue={state.auction * defaults.fees_percent}
                formulaValue={state.fees_percent}
                onFormulaChange={(v) => onUpdate({ fees_percent: v })}
              />
              <EditRow
                label={`Transferencia (${(state.transfer_percent * 100).toFixed(1)}%)`}
                value={transfer}
                onChange={(v) => {
                  const base = state.auction + fees;
                  onUpdate({ transfer_percent: base > 0 ? v / base : state.transfer_percent });
                }}
                defaultValue={(state.auction + fees) * defaults.transfer_percent}
                formulaValue={state.transfer_percent}
                onFormulaChange={(v) => onUpdate({ transfer_percent: v })}
              />

              <SectionHeader label="Costos USA" />
              <EditRow label="Grúa" value={state.crane} onChange={(v) => onUpdate({ crane: v })} />
              <EditRow label="Transporte USA" value={state.transport} onChange={(v) => onUpdate({ transport: v })} />
              <EditRow label="Comisión" value={state.commission} onChange={(v) => onUpdate({ commission: v })} defaultValue={defaults.commission} />
              {showDoc && (
                <EditRow label="Documentación" value={state.documentation} onChange={(v) => onUpdate({ documentation: v })} defaultValue={defaults.documentation} />
              )}
              {showHybrid && (
                <EditRow label="Costo híbrido/eléctrico" value={state.hybrid_export_cost} onChange={(v) => onUpdate({ hybrid_export_cost: v })} defaultValue={defaults.hybrid_export_cost} />
              )}

              <SectionHeader label="CIF e impuestos" />
              <EditRow label="FOB / MSRP" value={state.fob_or_msrp} onChange={(v) => onUpdate({ fob_or_msrp: v })} />
              <EditRow label="Factor DP" value={state.gasoline_dp_factor} onChange={(v) => onUpdate({ gasoline_dp_factor: v })} defaultValue={defaults.gasoline_dp_factor} format="raw" inputStep={0.01} />
              <ReadRow label="CIF (calculado)" value={computed.computed_cif} />
              <EditRow
                label={`GA (${(state.ga_percent * 100).toFixed(1)}%)`}
                value={computed.computed_tax_ga}
                onChange={(v) => onUpdate({ ga_percent: computed.computed_cif > 0 ? v / computed.computed_cif : state.ga_percent })}
                defaultValue={defaults.ga_percent}
                formulaValue={state.ga_percent}
                onFormulaChange={(v) => onUpdate({ ga_percent: v })}
              />
              <EditRow
                label={`ICE (${(state.ice_percent * 100).toFixed(1)}%)`}
                value={computed.computed_tax_ice}
                onChange={(v) => {
                  const base = computed.computed_cif + computed.computed_tax_ga;
                  onUpdate({ ice_percent: base > 0 ? v / base : state.ice_percent });
                }}
                defaultValue={defaults.ice_percent}
                formulaValue={state.ice_percent}
                onFormulaChange={(v) => onUpdate({ ice_percent: v })}
              />
              <EditRow
                label={`IVA (${(state.iva_percent * 100).toFixed(1)}%)`}
                value={computed.computed_tax_iva}
                onChange={(v) => {
                  const base = computed.computed_cif + computed.computed_tax_ga;
                  onUpdate({ iva_percent: base > 0 ? v / base : state.iva_percent });
                }}
                defaultValue={defaults.iva_percent}
                formulaValue={state.iva_percent}
                onFormulaChange={(v) => onUpdate({ iva_percent: v })}
              />

              <SectionHeader label="Póliza / despacho" />
              <EditRow label="Factura garaje" value={state.policy_garage_invoice} onChange={(v) => onUpdate({ policy_garage_invoice: v })} defaultValue={defaults.policy_garage_invoice} />
              <EditRow label="Agencia" value={state.policy_agencia} onChange={(v) => onUpdate({ policy_agencia: v })} defaultValue={defaults.policy_agencia} />
              <EditRow label="Gas y SAO" value={state.policy_gas_and_sao} onChange={(v) => onUpdate({ policy_gas_and_sao: v })} defaultValue={defaults.policy_gas_and_sao} />
              <EditRow label="Factura ventas" value={state.policy_sales_invoice} onChange={(v) => onUpdate({ policy_sales_invoice: v })} defaultValue={defaults.policy_sales_invoice} />
              <EditRow label="Almacenaje" value={state.policy_storage} onChange={(v) => onUpdate({ policy_storage: v })} defaultValue={defaults.policy_storage} />

              <SectionHeader label="Tipo de cambio" />
              <EditRow label="Dólar oficial (Bs)" value={state.official_dollar} onChange={(v) => onUpdate({ official_dollar: v })} defaultValue={defaults.official_dollar} format="raw" inputStep={0.01} />
              <EditRow label="Dólar paralelo (Bs)" value={state.blue_dollar} onChange={(v) => onUpdate({ blue_dollar: v })} defaultValue={defaults.blue_dollar} format="raw" inputStep={0.01} />
            </tbody>
          </table>

          {/* Summary */}
          <div className="space-y-1 rounded-lg border border-(--color-line) p-3 text-sm">
            <div className="flex justify-between text-(--color-ink-soft)">
              <span>Impuestos + Póliza</span>
              <span className="tabular">{fmtUsd(taxesAndPolicy)}</span>
            </div>
          </div>

          <div className="rounded-lg bg-(--color-ink) p-4 text-(--color-paper)">
            <p className="text-xs uppercase tracking-wide opacity-60">Costo total estimado</p>
            <p className="mt-0.5 text-2xl font-bold tabular">{fmtUsd(computed.computed_total_usd)}</p>
            <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
              <div>
                <p className="opacity-60">En Bs (oficial)</p>
                <p className="tabular font-semibold">{fmtBob(computed.computed_total_bob)}</p>
              </div>
              <div>
                <p className="opacity-60">USD (paralelo)</p>
                <p className="tabular font-semibold">{fmtUsd(computed.computed_total_usd_blue)}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
