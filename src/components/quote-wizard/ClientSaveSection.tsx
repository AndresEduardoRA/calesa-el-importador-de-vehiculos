import { Loader2, Save } from "lucide-react";
import { cn } from "@/lib/utils";
import { LeadCombobox } from "./LeadCombobox";
import type { WizardState } from "./types";
import type { WizardUpdate } from "./wizard-view-types";

type SelectedLead = { id: string; name: string } | null;

const QUOTE_KINDS = [
  { key: "preliminary", label: "Preventa" },
  { key: "final", label: "Final (con invoice)" },
] as const;

interface ClientSaveSectionProps {
  state: WizardState;
  update: WizardUpdate;
  selectedLead: SelectedLead;
  onLeadChange: (lead: SelectedLead) => void;
  saving: boolean;
  saveError: string | null;
  onSave: () => void;
}

export function ClientSaveSection({
  state,
  update,
  selectedLead,
  onLeadChange,
  saving,
  saveError,
  onSave,
}: ClientSaveSectionProps) {
  return (
    <div className="card p-5 space-y-3">
      <h2 className="font-semibold">Cliente / lead (opcional)</h2>
      <LeadCombobox value={selectedLead} onChange={onLeadChange} />

      {/* Tipo de cotización */}
      <div>
        <p className="mb-1.5 text-xs font-medium text-(--color-ink-soft)">
          Tipo de cotización
        </p>
        <div className="flex gap-2">
          {QUOTE_KINDS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              onClick={() => update({ kind: key })}
              className={cn(
                "rounded-full border px-3 py-1 text-sm font-medium transition-colors",
                state.kind === key
                  ? "border-(--color-copper) bg-(--color-copper) text-white"
                  : "border-(--color-line) hover:border-(--color-copper)/60 hover:text-(--color-copper)",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Datos de invoice — solo cuando kind === "final" */}
      {state.kind === "final" && (
        <div className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-4 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
            Datos de invoice
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">N° Invoice</label>
              <input
                className="input"
                placeholder="INV-12345"
                value={state.invoice_number}
                onChange={(e) => update({ invoice_number: e.target.value })}
              />
            </div>
            <div>
              <label className="label">Fecha invoice</label>
              <input
                className="input"
                type="date"
                value={state.invoice_date}
                onChange={(e) => update({ invoice_date: e.target.value })}
              />
            </div>
            <div>
              <label className="label">Monto invoice (USD)</label>
              <input
                className="input"
                type="number"
                min="0"
                step="0.01"
                placeholder="0.00"
                value={state.invoice_amount_usd ?? ""}
                onChange={(e) =>
                  update({
                    invoice_amount_usd: e.target.value
                      ? Number(e.target.value)
                      : null,
                  })
                }
              />
            </div>
            <div>
              <label className="label">URL invoice</label>
              <input
                className="input"
                type="url"
                placeholder="https://…"
                value={state.invoice_url}
                onChange={(e) => update({ invoice_url: e.target.value })}
              />
            </div>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={onSave}
        disabled={saving}
        className="btn btn-copper w-full gap-1.5"
      >
        {saving ? (
          <Loader2 size={15} className="animate-spin" />
        ) : (
          <Save size={15} />
        )}
        Guardar cotización
      </button>
      {saveError && <p className="text-sm text-(--color-rust)">{saveError}</p>}
    </div>
  );
}
