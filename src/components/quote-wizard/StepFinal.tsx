"use client";

import { Save, Loader2, ChevronLeft } from "lucide-react";
import { fmtUsd, fmtBob } from "@/lib/utils";
import type { computeQuote } from "@/lib/quote";
import type { LeadSafe } from "@/types/database";
import type { WizardDefaults, WizardState } from "./types";
import { XCell } from "./XCell";

export function StepFinal({
  state,
  computed,
  defaults,
  leads,
  saving,
  saveError,
  onUpdate,
  onSave,
  onBack,
}: {
  state: WizardState;
  computed: ReturnType<typeof computeQuote>;
  defaults: WizardDefaults;
  leads: Pick<LeadSafe, "id" | "full_name">[];
  saving: boolean;
  saveError: string | null;
  onUpdate: (u: Partial<WizardState>) => void;
  onSave: () => void;
  onBack: () => void;
}) {
  const fees = computed.computed_fees;
  const transfer = computed.computed_transfer_usa;
  const showDoc = state.vehicleType === "auto" || state.vehicleType === "hybrid";
  const showHybrid = state.vehicleType === "hybrid";
  const taxesAndPolicy = computed.computed_tax_total + computed.computed_policy;

  return (
    <div className="space-y-5">
      {/* Total hero */}
      <div className="card overflow-hidden">
        <div className="bg-(--color-ink) p-5 text-(--color-paper)">
          <p className="text-xs uppercase tracking-wide opacity-60">Costo total estimado</p>
          <p className="mt-1 text-4xl font-bold tabular">{fmtUsd(computed.computed_total_usd)}</p>
          <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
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
        <div className="p-5 space-y-3">
          {state.linkedVehicle && (
            <p className="text-sm text-(--color-ink-soft)">
              Vehículo:{" "}
              <span className="font-medium text-foreground">{state.linkedVehicle.name}</span>{" "}
              · Lote {state.linkedVehicle.lot}
            </p>
          )}
          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            className="btn btn-copper w-full gap-1.5"
          >
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
            Guardar cotización
          </button>
          {saveError && <p className="text-sm text-(--color-rust)">{saveError}</p>}
        </div>
      </div>

      {/* Lead / client */}
      <div className="card p-5">
        <h2 className="mb-3 font-semibold">Cliente / lead (opcional)</h2>
        <select
          className="select"
          value={state.leadId}
          onChange={(e) => onUpdate({ leadId: e.target.value })}
        >
          <option value="">— Ninguno —</option>
          {leads.map((l) => (
            <option key={l.id} value={l.id}>
              {l.full_name}
            </option>
          ))}
        </select>
      </div>

      {/* Full editable breakdown */}
      <div className="card p-5">
        <h2 className="mb-1 font-semibold">Desglose completo</h2>
        <p className="mb-4 text-xs text-(--color-ink-faint)">
          Clic para editar · Doble clic en calculados para editar el %
        </p>

        <div className="divide-y divide-(--color-line)">
          {/* Remate */}
          <SectionHeader label="Remate (USA)" />
          <EditRow label="Subasta" value={state.auction} onChange={(v) => onUpdate({ auction: v })} />
          <EditRow
            label={`Fees (${(state.fees_percent * 100).toFixed(1)}%)`}
            value={fees}
            onChange={(v) => onUpdate({ fees_percent: state.auction > 0 ? v / state.auction : state.fees_percent })}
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
            formulaValue={state.transfer_percent}
            onFormulaChange={(v) => onUpdate({ transfer_percent: v })}
          />

          {/* USA costs */}
          <SectionHeader label="Costos USA" />
          <EditRow label="Grúa" value={state.crane} onChange={(v) => onUpdate({ crane: v })} />
          <EditRow label="Transporte USA" value={state.transport} onChange={(v) => onUpdate({ transport: v })} />
          <EditRow label="Comisión" value={state.commission} onChange={(v) => onUpdate({ commission: v })} defaultValue={defaults.commission} />
          {showDoc && <EditRow label="Documentación" value={state.documentation} onChange={(v) => onUpdate({ documentation: v })} defaultValue={defaults.documentation} />}
          {showHybrid && <EditRow label="Costo híbrido/eléctrico" value={state.hybrid_export_cost} onChange={(v) => onUpdate({ hybrid_export_cost: v })} defaultValue={defaults.hybrid_export_cost} />}

          {/* CIF & taxes */}
          <SectionHeader label="CIF e impuestos" />
          <EditRow label="FOB / MSRP" value={state.fob_or_msrp} onChange={(v) => onUpdate({ fob_or_msrp: v })} />
          <ReadRow label="CIF (base imponible)" value={computed.computed_cif} />
          <EditRow
            label={`GA (${(state.ga_percent * 100).toFixed(1)}%)`}
            value={computed.computed_tax_ga}
            onChange={(v) => onUpdate({ ga_percent: computed.computed_cif > 0 ? v / computed.computed_cif : state.ga_percent })}
            formulaValue={state.ga_percent}
            onFormulaChange={(v) => onUpdate({ ga_percent: v })}
            defaultValue={defaults.ga_percent}
          />
          <EditRow
            label={`ICE (${(state.ice_percent * 100).toFixed(1)}%)`}
            value={computed.computed_tax_ice}
            onChange={(v) => {
              const base = computed.computed_cif + computed.computed_tax_ga;
              onUpdate({ ice_percent: base > 0 ? v / base : state.ice_percent });
            }}
            formulaValue={state.ice_percent}
            onFormulaChange={(v) => onUpdate({ ice_percent: v })}
            defaultValue={defaults.ice_percent}
          />
          <EditRow
            label={`IVA (${(state.iva_percent * 100).toFixed(1)}%)`}
            value={computed.computed_tax_iva}
            onChange={(v) => {
              const base = computed.computed_cif + computed.computed_tax_ga;
              onUpdate({ iva_percent: base > 0 ? v / base : state.iva_percent });
            }}
            formulaValue={state.iva_percent}
            onFormulaChange={(v) => onUpdate({ iva_percent: v })}
            defaultValue={defaults.iva_percent}
          />

          {/* Policy */}
          <SectionHeader label="Póliza / despacho" />
          <EditRow label="Factura garaje" value={state.policy_garage_invoice} onChange={(v) => onUpdate({ policy_garage_invoice: v })} defaultValue={defaults.policy_garage_invoice} />
          <EditRow label="Agencia" value={state.policy_agencia} onChange={(v) => onUpdate({ policy_agencia: v })} defaultValue={defaults.policy_agencia} />
          <EditRow label="Gas y SAO" value={state.policy_gas_and_sao} onChange={(v) => onUpdate({ policy_gas_and_sao: v })} defaultValue={defaults.policy_gas_and_sao} />
          <EditRow label="Factura ventas" value={state.policy_sales_invoice} onChange={(v) => onUpdate({ policy_sales_invoice: v })} defaultValue={defaults.policy_sales_invoice} />
          <EditRow label="Almacenaje" value={state.policy_storage} onChange={(v) => onUpdate({ policy_storage: v })} defaultValue={defaults.policy_storage} />
          <ReadRow label="Impuestos + Póliza" value={taxesAndPolicy} bold />
        </div>
      </div>

      <button type="button" onClick={onBack} className="btn btn-ghost gap-1.5">
        <ChevronLeft size={15} />
        Volver a editar
      </button>
    </div>
  );
}

function SectionHeader({ label }: { label: string }) {
  return (
    <div className="pb-0.5 pt-3 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
      {label}
    </div>
  );
}

function EditRow({
  label,
  value,
  onChange,
  defaultValue,
  formulaValue,
  onFormulaChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  defaultValue?: number;
  formulaValue?: number;
  onFormulaChange?: (v: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-1">
      <span className="flex-1 text-sm text-(--color-ink-soft)">{label}</span>
      <div className="w-40">
        <XCell
          value={value}
          onChange={onChange}
          defaultValue={defaultValue}
          formulaValue={formulaValue}
          onFormulaChange={onFormulaChange}
        />
      </div>
    </div>
  );
}

function ReadRow({ label, value, bold }: { label: string; value: number; bold?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-4 py-1 ${bold ? "font-semibold" : ""}`}>
      <span className="flex-1 text-sm text-(--color-ink-soft)">{label}</span>
      <span className="w-40 text-right font-mono text-sm px-3">{fmtUsd(value)}</span>
    </div>
  );
}
