import { computeQuote } from "@/lib/quote";
import { WizardState } from "./types";
import { XCell } from "./XCell";
import { LeadSafe } from "@/types/database";
import { X } from "lucide-react";
import { fmtBob, fmtUsd } from "@/lib/utils";

function PreviewRow({
  label,
  value,
  onChange,
  format,
  formulaValue,
  onFormulaChange,
  inputStep,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  format?: "usd" | "pct" | "raw";
  formulaValue?: number;
  onFormulaChange?: (v: number) => void;
  inputStep?: number;
}) {
  return (
    <tr className="border-b border-(--color-line) last:border-0">
      <td className="py-1.5 pr-4 text-sm text-(--color-ink-soft)">{label}</td>
      <td className="py-1 w-40">
        <XCell
          value={value}
          onChange={onChange}
          format={format}
          formulaValue={formulaValue}
          onFormulaChange={onFormulaChange}
          inputStep={inputStep}
        />
      </td>
    </tr>
  );
}

export function PreviewModal({
  state,
  computed,
  leads,
  onUpdate,
  onClose,
}: {
  state: WizardState;
  computed: ReturnType<typeof computeQuote>;
  leads: Pick<LeadSafe, "id" | "full_name">[];
  onUpdate: (updates: Partial<WizardState>) => void;
  onClose: () => void;
}) {
  const set = (k: keyof WizardState) => (v: number) =>
    onUpdate({ [k]: v } as Partial<WizardState>);
  const pct = (k: keyof WizardState) => (v: number) =>
    onUpdate({ [k]: v } as Partial<WizardState>);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-8 overflow-y-auto">
      <div className="w-full max-w-xl rounded-xl border border-(--color-line) bg-(--color-paper) shadow-xl">
        <div className="flex items-center justify-between border-b border-(--color-line) p-4">
          <h2 className="font-semibold">Vista previa de la cotización</h2>
          <button onClick={onClose} className="btn btn-ghost btn-sm">
            <X size={14} />
          </button>
        </div>
        <div className="p-4 space-y-4 text-sm">
          <p className="text-xs text-(--color-ink-faint)">
            Clic en cualquier valor para editarlo · Doble clic en calculados
            para editar el %
          </p>

          <table className="w-full">
            <tbody>
              <tr className="border-b border-(--color-line)">
                <td
                  colSpan={2}
                  className="pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)"
                >
                  Remate (USA)
                </td>
              </tr>
              <PreviewRow
                label="Subasta"
                value={state.auction}
                onChange={set("auction")}
              />
              <PreviewRow
                label={`Fees (${(state.fees_percent * 100).toFixed(1)}%)`}
                value={computed.computed_fees}
                onChange={(v) =>
                  onUpdate({
                    fees_percent:
                      state.auction > 0
                        ? v / state.auction
                        : state.fees_percent,
                  })
                }
                formulaValue={state.fees_percent}
                onFormulaChange={pct("fees_percent")}
              />
              <PreviewRow
                label={`Transferencia (${(state.transfer_percent * 100).toFixed(1)}%)`}
                value={computed.computed_transfer_usa}
                onChange={(v) => {
                  const base = state.auction + computed.computed_fees;
                  onUpdate({
                    transfer_percent:
                      base > 0 ? v / base : state.transfer_percent,
                  });
                }}
                formulaValue={state.transfer_percent}
                onFormulaChange={pct("transfer_percent")}
              />

              <tr className="border-b border-(--color-line)">
                <td
                  colSpan={2}
                  className="pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)"
                >
                  Costos USA
                </td>
              </tr>
              <PreviewRow
                label="Grúa"
                value={state.crane}
                onChange={set("crane")}
              />
              <PreviewRow
                label="Transporte USA"
                value={state.transport}
                onChange={set("transport")}
              />
              <PreviewRow
                label="Comisión"
                value={state.commission}
                onChange={set("commission")}
              />
              {(state.vehicleType === "auto" ||
                state.vehicleType === "hybrid") && (
                <PreviewRow
                  label="Documentación"
                  value={state.documentation}
                  onChange={set("documentation")}
                />
              )}
              {state.vehicleType === "hybrid" && (
                <PreviewRow
                  label="Costo híbrido/eléctrico"
                  value={state.hybrid_export_cost}
                  onChange={set("hybrid_export_cost")}
                />
              )}

              <tr className="border-b border-(--color-line)">
                <td
                  colSpan={2}
                  className="pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)"
                >
                  CIF e Impuestos
                </td>
              </tr>
              <PreviewRow
                label="FOB / MSRP"
                value={state.fob_or_msrp}
                onChange={set("fob_or_msrp")}
              />
              <PreviewRow
                label="Factor DP"
                value={state.gasoline_dp_factor}
                onChange={set("gasoline_dp_factor")}
                format="raw"
                inputStep={0.01}
              />
              <tr>
                <td className="py-1 pr-4 text-(--color-ink-soft)">
                  CIF (calc.)
                </td>
                <td className="py-1 px-3 text-right font-mono text-xs text-(--color-ink-soft)">
                  {fmtUsd(computed.computed_cif)}
                </td>
              </tr>
              <PreviewRow
                label="% GA"
                value={state.ga_percent}
                onChange={pct("ga_percent")}
                format="pct"
                formulaValue={state.ga_percent}
                onFormulaChange={pct("ga_percent")}
              />
              <PreviewRow
                label="% ICE"
                value={state.ice_percent}
                onChange={pct("ice_percent")}
                format="pct"
                formulaValue={state.ice_percent}
                onFormulaChange={pct("ice_percent")}
              />
              <PreviewRow
                label="% IVA"
                value={state.iva_percent}
                onChange={pct("iva_percent")}
                format="pct"
                formulaValue={state.iva_percent}
                onFormulaChange={pct("iva_percent")}
              />
              <tr>
                <td className="py-1 pr-4 text-(--color-ink-soft)">
                  Impuestos total
                </td>
                <td className="py-1 px-3 text-right font-mono text-xs">
                  {fmtUsd(computed.computed_tax_total)}
                </td>
              </tr>
              <tr>
                <td className="py-1 pr-4 text-(--color-ink-soft)">
                  Póliza / despacho
                </td>
                <td className="py-1 px-3 text-right font-mono text-xs">
                  {fmtUsd(computed.computed_policy)}
                </td>
              </tr>

              <tr className="border-b border-(--color-line)">
                <td
                  colSpan={2}
                  className="pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)"
                >
                  Tipo de cambio
                </td>
              </tr>
              <PreviewRow
                label="Dólar oficial (Bs)"
                value={state.official_dollar}
                onChange={set("official_dollar")}
                format="raw"
                inputStep={0.01}
              />
              <PreviewRow
                label="Dólar paralelo (Bs)"
                value={state.blue_dollar}
                onChange={set("blue_dollar")}
                format="raw"
                inputStep={0.01}
              />
            </tbody>
          </table>

          <div className="rounded-lg bg-(--color-ink) p-4 text-(--color-paper)">
            <p className="text-xs uppercase tracking-wide opacity-60">
              Costo total estimado
            </p>
            <p className="mt-0.5 text-2xl font-bold tabular">
              {fmtUsd(computed.computed_total_usd)}
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
              <div>
                <p className="opacity-60">En Bs (oficial)</p>
                <p className="tabular font-semibold">
                  {fmtBob(computed.computed_total_bob)}
                </p>
              </div>
              <div>
                <p className="opacity-60">USD (paralelo)</p>
                <p className="tabular font-semibold">
                  {fmtUsd(computed.computed_total_usd_blue)}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
