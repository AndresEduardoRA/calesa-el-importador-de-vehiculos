"use client";

import { useState, useMemo } from "react";
import { ChevronRight, FileText, Loader2, Save, Search, X } from "lucide-react";
import { computeQuote } from "@/lib/quote";
import { fmtUsd, fmtBob, cn } from "@/lib/utils";
import type { AppSettings, LeadSafe, Vehicle } from "@/types/database";
import { useScrapingStore } from "@/lib/stores/scraping-store";
import { lookupVehicleByLot } from "@/app/(app)/cotizaciones/nuevo-flujo/actions";
import { saveQuote } from "@/app/(app)/cotizaciones/nuevo/actions";
import { initState, makeDefaults, toQuoteInputs, extractLot } from "./utils";
import type { VehicleType, WizardState } from "./types";
import { ScrapedVehicleModal } from "./ScrapedVehicleModal";
import { XCell } from "./XCell";
import { DP_BY_YEAR } from "./const";

const VEHICLE_TYPES: { key: VehicleType; label: string }[] = [
  { key: "moto", label: "Moto" },
  { key: "auto", label: "Auto" },
  { key: "usa_chile", label: "Auto USA→Chile" },
  { key: "hybrid", label: "Híbrido / Eléctrico" },
];

export function QuoteWizard({
  settings,
  vehicles: _vehicles,
  leads,
}: {
  settings: AppSettings;
  vehicles: Pick<Vehicle, "id" | "name" | "lot">[];
  leads: Pick<LeadSafe, "id" | "full_name">[];
}) {
  const defaults = useMemo(() => makeDefaults(settings), [settings]);
  const [state, setState] = useState<WizardState>(() => initState(settings));
  const [showScrapedModal, setShowScrapedModal] = useState(false);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const showDoc =
    state.vehicleType === "auto" || state.vehicleType === "hybrid";
  const showHybrid = state.vehicleType === "hybrid";

  const scraping = useScrapingStore();

  const computed = useMemo(() => computeQuote(toQuoteInputs(state)), [state]);

  function update(updates: Partial<WizardState>) {
    setState((p) => ({ ...p, ...updates }));
  }

  const scrapingDone =
    scraping.status === "done" && scraping.data != null && !state.linkedVehicle;

  async function handleLookup(lotOrUrl: string) {
    const lot = extractLot(lotOrUrl);
    if (!lot) return;
    setLookupLoading(true);
    setLookupError(null);
    const res = await lookupVehicleByLot(lot);
    setLookupLoading(false);
    if (res.error) {
      setLookupError(res.error);
      return;
    }
    if (res.vehicle) {
      update({ linkedVehicle: res.vehicle, lotOrUrl });
    } else if (lotOrUrl.includes("copart.com") || lotOrUrl.includes("/lot/")) {
      update({ lotOrUrl });
      scraping.startScraping(lotOrUrl);
      setLookupError("Vehículo no encontrado en BD. Importando desde Copart…");
    } else {
      setLookupError(
        "Vehículo no encontrado. Ingresa la URL de Copart para importarlo.",
      );
    }
  }

  async function handleSave() {
    setSaving(true);
    setSaveError(null);
    await saveQuote(toQuoteInputs(state), {
      vehicle_id: state.linkedVehicle?.id ?? null,
      lead_id: state.leadId || null,
    }).catch((e: unknown) => {
      if (e instanceof Error && e.message !== "NEXT_REDIRECT") {
        setSaveError(e.message);
      }
    });
    setSaving(false);
  }

  const [advancedOpen, setAdvancedOpen] = useState(false);

  const advancedModified =
    state.flete !== defaults.flete ||
    state.sure_percent !== defaults.sure_percent ||
    state.gto_pto !== defaults.gto_pto ||
    state.gto_garage !== defaults.gto_garage ||
    state.utility !== defaults.utility;

  function resetAdvanced() {
    update({
      flete: defaults.flete,
      sure_percent: defaults.sure_percent,
      gto_pto: defaults.gto_pto,
      gto_garage: defaults.gto_garage,
      utility: defaults.utility,
    });
  }

  const taxesAndPolicy = computed.computed_tax_total + computed.computed_policy;

  return (
    <div className="space-y-4">
      {scrapingDone && (
        <button
          type="button"
          onClick={() => setShowScrapedModal(true)}
          className="flex w-full items-center gap-3 rounded-lg border border-(--color-copper) bg-(--color-copper)/5 px-4 py-3 text-left transition-colors hover:bg-(--color-copper)/10"
        >
          <FileText size={16} className="shrink-0 text-(--color-copper)" />
          <span className="text-sm font-medium text-(--color-copper)">
            Vehículo listo para revisar — clic para confirmar datos
          </span>
          <ChevronRight
            size={14}
            className="ml-auto shrink-0 text-(--color-copper)"
          />
        </button>
      )}

      <div className="space-y-4">
        <div className="card p-5">
          <h2 className="mb-1 font-semibold">Vehículo (opcional)</h2>
          <p className="mb-4 text-sm text-(--color-ink-soft)">
            Ingresa el número de lote o URL de Copart para vincular la
            cotización. Puedes avanzar sin vincular.
          </p>

          <div className="flex gap-2">
            <input
              className="input flex-1"
              placeholder="Número de lote o URL de Copart…"
              value={state.lotOrUrl}
              onChange={(e) => update({ lotOrUrl: e.target.value })}
              onKeyDown={(e) =>
                e.key === "Enter" && handleLookup(state.lotOrUrl)
              }
            />
            <button
              type="button"
              onClick={() => handleLookup(state.lotOrUrl)}
              disabled={lookupLoading || !state.lotOrUrl.trim()}
              className="btn btn-copper gap-1.5 shrink-0"
            >
              {lookupLoading ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Search size={14} />
              )}
              Buscar
            </button>
          </div>

          {lookupError && (
            <p className="mt-2 text-sm text-(--color-ink-soft)">
              {lookupError}
            </p>
          )}

          {scraping.status === "loading" && (
            <div className="mt-3 flex items-center gap-2 text-sm text-(--color-ink-soft)">
              <Loader2 size={13} className="animate-spin" />
              Importando desde Copart… puedes avanzar al siguiente paso mientras
              carga.
            </div>
          )}
          {scraping.status === "error" && (
            <p className="mt-2 text-sm text-(--color-rust)">
              No se pudo importar el vehículo desde Copart.
            </p>
          )}
        </div>

        {state.linkedVehicle && (
          <div className="card p-4">
            <div className="flex items-start gap-3">
              {state.linkedVehicle.image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={state.linkedVehicle.image_url}
                  alt=""
                  className="h-20 w-28 shrink-0 rounded-lg object-cover"
                />
              )}
              <div className="flex-1 min-w-0 space-y-0.5">
                <p className="font-semibold leading-snug truncate">
                  {state.linkedVehicle.name}
                </p>
                <p className="text-sm text-(--color-ink-soft)">
                  Lote {state.linkedVehicle.lot}
                </p>
              </div>
              <button
                type="button"
                onClick={() => update({ linkedVehicle: null })}
                className="btn btn-ghost btn-sm shrink-0"
                title="Desvincular"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        {!state.linkedVehicle && !state.lotOrUrl && (
          <p className="text-center text-sm text-(--color-ink-faint)">
            Si omites este paso, puedes agregar el lote en cualquier momento.
          </p>
        )}
      </div>

      <div className="card p-5 grid grid-cols-12 gap-4">
        <div className="col-span-5 grid gap-4">
          <div className="grid grid-cols-2 gap-4 text-(--color-ink-soft)">
            {[
              {
                k: "official_dollar" as const,
                label: "Dólar oficial",
                def: defaults.official_dollar,
              },
              {
                k: "blue_dollar" as const,
                label: "Dólar paralelo",
                def: defaults.blue_dollar,
              },
            ].map(({ k, label, def }) => (
              <XCell
                key={k}
                label={label}
                value={state[k]}
                onChange={(v) => update({ [k]: v })}
                defaultValue={def}
                format="raw"
                inputStep={0.01}
                color="yellow"
              />
            ))}
          </div>
          <XCell
            label="Valor tabla (FOB o MSRP)"
            value={state.fob_or_msrp}
            onChange={(v) => update({ fob_or_msrp: v })}
            color="yellow"
          />
          <XCell
            label="Factor DP Gasolina"
            value={state.gasoline_dp_factor}
            onChange={(v) => update({ gasoline_dp_factor: v })}
            defaultValue={defaults.gasoline_dp_factor}
            format="raw"
            inputStep={0.01}
          />
        </div>

        <div className="col-span-7 grid gap-4">
          <XCell
            label="Remate Aproximado"
            value={state.auction}
            onChange={(v) => update({ auction: v })}
            color="yellow"
          />
          <XCell
            label="Fees / Tarifa USA"
            value={computed.computed_fees}
            onChange={(v) =>
              update({
                fees_percent:
                  state.auction > 0 ? v / state.auction : state.fees_percent,
              })
            }
            defaultValue={state.auction * defaults.fees_percent}
            formulaValue={state.fees_percent}
            onFormulaChange={(v) => update({ fees_percent: v })}
            formulaHint={`${(state.fees_percent * 100).toFixed(2)}% de la subasta`}
            rate={state.fees_percent}
            color="yellow"
          />
          <XCell
            label="Transferencia a USA"
            value={computed.computed_transfer_usa}
            onChange={(v) => {
              const base = state.auction + computed.computed_fees;
              update({
                transfer_percent: base > 0 ? v / base : state.transfer_percent,
              });
            }}
            defaultValue={
              (state.auction + computed.computed_fees) *
              defaults.transfer_percent
            }
            formulaValue={state.transfer_percent}
            onFormulaChange={(v) => update({ transfer_percent: v })}
            formulaHint={`${(state.transfer_percent * 100).toFixed(2)}% de (subasta + fees)`}
            rate={state.transfer_percent}
            color="yellow"
          />
          <div className="flex flex-wrap gap-2">
            {VEHICLE_TYPES.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  const nextHasDoc = key === "auto" || key === "hybrid";
                  const nextHasHybrid = key === "hybrid";
                  update({
                    vehicleType: key,
                    ...(!nextHasDoc ? { documentation: 0 } : {}),
                    ...(!nextHasHybrid ? { hybrid_export_cost: 0 } : {}),
                  });
                }}
                className={cn(
                  "rounded-full border px-3 py-1 text-sm font-medium transition-colors",
                  state.vehicleType === key
                    ? "border-(--color-copper) bg-(--color-copper) text-white"
                    : "border-(--color-line) hover:border-(--color-copper)/60 hover:text-(--color-copper)",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {(
            [
              { k: "crane" as const, label: "Grúa", show: true },
              {
                k: "transport" as const,
                label: "Transporte USA",
                show: true,
              },
              {
                k: "commission" as const,
                label: "Comisión",
                show: true,
                def: defaults.commission,
              },
              {
                k: "documentation" as const,
                label: "Documentación de ingreso",
                show: showDoc,
                def: defaults.documentation,
              },
              {
                k: "hybrid_export_cost" as const,
                label: "Costo híbrido / eléctrico",
                show: showHybrid,
                def: defaults.hybrid_export_cost,
              },
            ] as {
              k: keyof WizardState;
              label: string;
              show: boolean;
              def?: number;
            }[]
          )
            .filter((r) => r.show)
            .map(({ k, label, def }) => (
              <XCell
                key={k}
                label={label}
                value={state[k] as number}
                onChange={(v) => update({ [k]: v } as Partial<WizardState>)}
                defaultValue={def}
                color="green"
              />
            ))}

          <XCell label="Póliza" value={taxesAndPolicy} onChange={() => {}} />
        </div>
      </div>

      {/* Total */}
      <div className="card overflow-hidden">
        <div className="bg-(--color-ink) p-5 text-(--color-paper)">
          <p className="text-xs uppercase tracking-wide opacity-60">
            Costo total estimado
          </p>
          <p className="mt-1 text-4xl font-bold tabular">
            {fmtUsd(computed.computed_total_usd)}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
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

      {/* Cliente + guardar */}
      <div className="card p-5 space-y-3">
        <h2 className="font-semibold">Cliente / lead (opcional)</h2>
        <select
          className="select"
          value={state.leadId}
          onChange={(e) => update({ leadId: e.target.value })}
        >
          <option value="">— Ninguno —</option>
          {leads.map((l) => (
            <option key={l.id} value={l.id}>
              {l.full_name}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={handleSave}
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
        {saveError && (
          <p className="text-sm text-(--color-rust)">{saveError}</p>
        )}
      </div>

      {showScrapedModal && scraping.data && (
        <ScrapedVehicleModal
          lot={extractLot(state.lotOrUrl)}
          data={scraping.data}
          onSave={(vehicle) => {
            update({ linkedVehicle: vehicle });
            setShowScrapedModal(false);
            scraping.reset();
          }}
          onClose={() => setShowScrapedModal(false)}
        />
      )}
    </div>
  );
}
