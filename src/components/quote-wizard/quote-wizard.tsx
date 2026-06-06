"use client";

import { useState, useMemo, useEffect } from "react";
import {
  ChevronRight,
  ChevronLeft,
  Eye,
  Check,
  Loader2,
  Search,
  Car,
  Zap,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Save,
  X,
  RotateCcw,
  FileText,
} from "lucide-react";
import { computeQuote, defaultInputs, type QuoteInputs } from "@/lib/quote";
import { fmtUsd, fmtBob, cn } from "@/lib/utils";
import type { AppSettings, LeadSafe, Vehicle } from "@/types/database";
import { useScrapingStore } from "@/lib/stores/scraping-store";
import {
  lookupVehicleByLot,
  createVehicleFromScrapedData,
} from "@/app/(app)/cotizaciones/nuevo-flujo/actions";
import { saveQuote } from "@/app/(app)/cotizaciones/nuevo/actions";
import type { CopartScrapedData } from "@/app/(app)/vehiculos/actions-copart";

// ─── Types ────────────────────────────────────────────────────────────────────

type VehicleType = "moto" | "auto" | "usa_chile" | "hybrid";

interface LinkedVehicle {
  id: string;
  lot: string;
  name: string;
  image_url: string | null;
}

interface WizardState {
  lotOrUrl: string;
  linkedVehicle: LinkedVehicle | null;
  leadId: string;
  auction: number;
  fees_percent: number;
  transfer_percent: number;
  vehicleType: VehicleType | null;
  crane: number;
  transport: number;
  commission: number;
  documentation: number;
  hybrid_export_cost: number;
  fob_or_msrp: number;
  gasoline_dp_factor: number;
  ga_percent: number;
  iva_percent: number;
  ice_percent: number;
  flete: number;
  sure_percent: number;
  gto_pto: number;
  gto_garage: number;
  utility: number;
  policy_garage_invoice: number;
  policy_agencia: number;
  policy_gas_and_sao: number;
  policy_sales_invoice: number;
  policy_storage: number;
  official_dollar: number;
  blue_dollar: number;
}

function initState(s: AppSettings): WizardState {
  const d = defaultInputs(s);
  return {
    lotOrUrl: "",
    linkedVehicle: null,
    leadId: "",
    auction: 0,
    fees_percent: d.fees_percent,
    transfer_percent: d.transfer_percent,
    vehicleType: null,
    crane: 0,
    transport: 0,
    commission: d.commission,
    documentation: d.documentation,
    hybrid_export_cost: d.hybrid_export_cost,
    fob_or_msrp: 0,
    gasoline_dp_factor: d.gasoline_dp_factor,
    ga_percent: d.ga_percent,
    iva_percent: d.iva_percent,
    ice_percent: d.ice_percent,
    flete: d.flete,
    sure_percent: d.sure_percent,
    gto_pto: d.gto_pto,
    gto_garage: d.gto_garage,
    utility: d.utility,
    policy_garage_invoice: d.policy_garage_invoice,
    policy_agencia: d.policy_agencia,
    policy_gas_and_sao: d.policy_gas_and_sao,
    policy_sales_invoice: d.policy_sales_invoice,
    policy_storage: d.policy_storage,
    official_dollar: d.official_dollar,
    blue_dollar: d.blue_dollar,
  };
}

function toQuoteInputs(s: WizardState): QuoteInputs {
  const hasDoc = s.vehicleType === "auto" || s.vehicleType === "hybrid";
  const hasHybrid = s.vehicleType === "hybrid";
  return {
    auction: s.auction,
    crane: s.crane,
    transport: s.transport,
    fob_or_msrp: s.fob_or_msrp,
    hybrid_export_cost: hasHybrid ? s.hybrid_export_cost : 0,
    commission: s.commission,
    documentation: hasDoc ? s.documentation : 0,
    blue_dollar: s.blue_dollar,
    official_dollar: s.official_dollar,
    fees_percent: s.fees_percent,
    transfer_percent: s.transfer_percent,
    gasoline_dp_factor: s.gasoline_dp_factor,
    sure_percent: s.sure_percent,
    flete: s.flete,
    gto_pto: s.gto_pto,
    gto_garage: s.gto_garage,
    utility: s.utility,
    ga_percent: s.ga_percent,
    iva_percent: s.iva_percent,
    ice_percent: s.ice_percent,
    policy_garage_invoice: s.policy_garage_invoice,
    policy_agencia: s.policy_agencia,
    policy_gas_and_sao: s.policy_gas_and_sao,
    policy_sales_invoice: s.policy_sales_invoice,
    policy_storage: s.policy_storage,
  };
}

function extractLot(input: string): string {
  const path = input.match(/\/lot\/(\d{6,})/);
  if (path) return path[1];
  const query = input.match(/[?&]lot(?:Number)?=(\d{6,})/i);
  if (query) return query[1];
  return input.trim();
}

// ─── DP factor quick-fill by year ─────────────────────────────────────────────

const DP_BY_YEAR: { year: number; factor: number }[] = [
  { year: 2026, factor: 1.0 },
  { year: 2025, factor: 0.9 },
  { year: 2024, factor: 0.8 },
  { year: 2023, factor: 0.7 },
  { year: 2021, factor: 0.6 },
  { year: 2020, factor: 0.55 },
  { year: 2019, factor: 0.5 },
  { year: 2018, factor: 0.45 },
];

// ─── XCell ────────────────────────────────────────────────────────────────────

type XMode = "view" | "edit" | "formula";

function XCell({
  value,
  onChange,
  format = "usd",
  className,
  formulaValue,
  onFormulaChange,
  formulaHint,
  inputStep,
  color,
}: {
  value: number;
  onChange: (v: number) => void;
  format?: "usd" | "pct" | "raw";
  className?: string;
  formulaValue?: number;
  onFormulaChange?: (v: number) => void;
  formulaHint?: string;
  inputStep?: number;
  color?: "yellow" | "green";
}) {
  const [mode, setMode] = useState<XMode>("view");

  function fmt(n: number) {
    if (format === "usd") return fmtUsd(n);
    if (format === "pct") return `${(n * 100).toFixed(2)}%`;
    return String(n);
  }

  if (mode !== "view") {
    const isFormula = mode === "formula";
    const val = isFormula ? (formulaValue ?? 0) : value;
    const handleChange = isFormula ? (onFormulaChange ?? onChange) : onChange;
    return (
      <input
        autoFocus
        type="number"
        className={cn("input tabular w-full text-right", className)}
        value={val || ""}
        onChange={(e) => handleChange(Number(e.target.value) || 0)}
        onBlur={() => setMode("view")}
        onKeyDown={(e) => {
          if (e.key === "Escape" || e.key === "Enter") setMode("view");
        }}
        step={isFormula ? 0.001 : (inputStep ?? 1)}
        placeholder={isFormula ? "%" : ""}
      />
    );
  }

  return (
    <div
      role="button"
      tabIndex={0}
      className={cn(
        "flex h-9 cursor-pointer select-none items-center justify-end rounded border border-(--color-line) px-3 font-mono text-sm transition-colors",
        color === "yellow"
          ? "bg-amber-50 hover:bg-amber-100 dark:bg-amber-900/20 dark:hover:bg-amber-900/30"
          : color === "green"
            ? "bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-900/20 dark:hover:bg-emerald-900/30"
            : "bg-(--color-surface) hover:bg-(--color-surface-2)",
        "hover:border-(--color-copper) focus:outline-none focus:ring-1 focus:ring-(--color-copper)",
        className,
      )}
      onClick={() => setMode("edit")}
      onDoubleClick={onFormulaChange ? () => setMode("formula") : undefined}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === "F2") setMode("edit");
      }}
      title={
        onFormulaChange && formulaHint
          ? `${formulaHint} · doble clic para editar %`
          : onFormulaChange
            ? "clic: edita resultado · doble clic: edita %"
            : undefined
      }
    >
      {fmt(value)}
    </div>
  );
}

// ─── Step bar ─────────────────────────────────────────────────────────────────

const STEP_LABELS = ["Vehículo", "Remate", "Tipo", "Impuestos", "Cambio"];

function StepBar({
  current,
  onPreview,
}: {
  current: number;
  onPreview: () => void;
}) {
  return (
    <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
      {STEP_LABELS.map((label, i) => {
        const idx = i + 1;
        const done = idx < current;
        const active = idx === current;
        return (
          <div key={idx} className="flex items-center gap-1.5">
            <div
              className={cn(
                "flex items-center gap-1.5 whitespace-nowrap text-sm",
                active
                  ? "font-semibold text-foreground"
                  : done
                    ? "text-(--color-ink-soft)"
                    : "text-(--color-ink-faint)",
              )}
            >
              <span
                className={cn(
                  "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                  active
                    ? "bg-(--color-copper) text-white"
                    : done
                      ? "bg-(--color-ink-soft)/20 text-(--color-ink-soft)"
                      : "bg-(--color-surface-2) text-(--color-ink-faint)",
                )}
              >
                {done ? <Check size={11} /> : idx}
              </span>
              <span className="hidden sm:inline">{label}</span>
            </div>
            {i < STEP_LABELS.length - 1 && (
              <div
                className={cn(
                  "h-px w-6 shrink-0",
                  done ? "bg-(--color-copper)/40" : "bg-(--color-line)",
                )}
              />
            )}
          </div>
        );
      })}
      <div className="flex-1" />
      <button
        type="button"
        onClick={onPreview}
        className="btn btn-ghost btn-sm shrink-0 gap-1.5"
        title="Previsualizar datos ingresados"
      >
        <Eye size={14} />
        <span className="hidden sm:inline">Vista previa</span>
      </button>
    </div>
  );
}

// ─── Preview modal ────────────────────────────────────────────────────────────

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

function PreviewModal({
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
            Clic en cualquier valor para editarlo · Doble clic en calculados para editar el %
          </p>

          <table className="w-full">
            <tbody>
              <tr className="border-b border-(--color-line)">
                <td colSpan={2} className="pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                  Remate (USA)
                </td>
              </tr>
              <PreviewRow label="Subasta" value={state.auction} onChange={set("auction")} />
              <PreviewRow
                label={`Fees (${(state.fees_percent * 100).toFixed(1)}%)`}
                value={computed.computed_fees}
                onChange={(v) => onUpdate({ fees_percent: state.auction > 0 ? v / state.auction : state.fees_percent })}
                formulaValue={state.fees_percent}
                onFormulaChange={pct("fees_percent")}
              />
              <PreviewRow
                label={`Transferencia (${(state.transfer_percent * 100).toFixed(1)}%)`}
                value={computed.computed_transfer_usa}
                onChange={(v) => {
                  const base = state.auction + computed.computed_fees;
                  onUpdate({ transfer_percent: base > 0 ? v / base : state.transfer_percent });
                }}
                formulaValue={state.transfer_percent}
                onFormulaChange={pct("transfer_percent")}
              />

              <tr className="border-b border-(--color-line)">
                <td colSpan={2} className="pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                  Costos USA
                </td>
              </tr>
              <PreviewRow label="Grúa" value={state.crane} onChange={set("crane")} />
              <PreviewRow label="Transporte USA" value={state.transport} onChange={set("transport")} />
              <PreviewRow label="Comisión" value={state.commission} onChange={set("commission")} />
              {(state.vehicleType === "auto" || state.vehicleType === "hybrid") && (
                <PreviewRow label="Documentación" value={state.documentation} onChange={set("documentation")} />
              )}
              {state.vehicleType === "hybrid" && (
                <PreviewRow label="Costo híbrido/eléctrico" value={state.hybrid_export_cost} onChange={set("hybrid_export_cost")} />
              )}

              <tr className="border-b border-(--color-line)">
                <td colSpan={2} className="pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                  CIF e Impuestos
                </td>
              </tr>
              <PreviewRow label="FOB / MSRP" value={state.fob_or_msrp} onChange={set("fob_or_msrp")} />
              <PreviewRow label="Factor DP" value={state.gasoline_dp_factor} onChange={set("gasoline_dp_factor")} format="raw" inputStep={0.01} />
              <tr>
                <td className="py-1 pr-4 text-(--color-ink-soft)">CIF (calc.)</td>
                <td className="py-1 px-3 text-right font-mono text-xs text-(--color-ink-soft)">{fmtUsd(computed.computed_cif)}</td>
              </tr>
              <PreviewRow label="% GA" value={state.ga_percent} onChange={pct("ga_percent")} format="pct" formulaValue={state.ga_percent} onFormulaChange={pct("ga_percent")} />
              <PreviewRow label="% ICE" value={state.ice_percent} onChange={pct("ice_percent")} format="pct" formulaValue={state.ice_percent} onFormulaChange={pct("ice_percent")} />
              <PreviewRow label="% IVA" value={state.iva_percent} onChange={pct("iva_percent")} format="pct" formulaValue={state.iva_percent} onFormulaChange={pct("iva_percent")} />
              <tr>
                <td className="py-1 pr-4 text-(--color-ink-soft)">Impuestos total</td>
                <td className="py-1 px-3 text-right font-mono text-xs">{fmtUsd(computed.computed_tax_total)}</td>
              </tr>
              <tr>
                <td className="py-1 pr-4 text-(--color-ink-soft)">Póliza / despacho</td>
                <td className="py-1 px-3 text-right font-mono text-xs">{fmtUsd(computed.computed_policy)}</td>
              </tr>

              <tr className="border-b border-(--color-line)">
                <td colSpan={2} className="pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                  Tipo de cambio
                </td>
              </tr>
              <PreviewRow label="Dólar oficial (Bs)" value={state.official_dollar} onChange={set("official_dollar")} format="raw" inputStep={0.01} />
              <PreviewRow label="Dólar paralelo (Bs)" value={state.blue_dollar} onChange={set("blue_dollar")} format="raw" inputStep={0.01} />
            </tbody>
          </table>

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

// ─── Scraped vehicle modal ─────────────────────────────────────────────────────

function ScrapedVehicleModal({
  lot,
  data,
  onSave,
  onClose,
}: {
  lot: string;
  data: CopartScrapedData;
  onSave: (vehicle: LinkedVehicle) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(data.name ?? "");
  const [year, setYear] = useState(String(data.year ?? ""));
  const [lotVal, setLotVal] = useState(lot);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    setSaving(true);
    const res = await createVehicleFromScrapedData(lotVal, { ...data, name, year: Number(year) || undefined });
    setSaving(false);
    if (res.error) { setError(res.error); return; }
    onSave({ id: res.id!, lot: lotVal, name, image_url: data.images?.[0] ?? null });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-xl border border-(--color-line) bg-(--color-paper) shadow-xl">
        <div className="flex items-center justify-between border-b border-(--color-line) p-4">
          <h2 className="font-semibold">Vehículo importado desde Copart</h2>
          <button onClick={onClose} className="btn btn-ghost btn-sm"><X size={14} /></button>
        </div>
        <div className="space-y-3 p-4">
          {data.images?.[0] && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={data.images[0]} alt="" className="w-full rounded-lg object-cover h-36" />
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Lote</label>
              <input className="input" value={lotVal} onChange={(e) => setLotVal(e.target.value)} />
            </div>
            <div>
              <label className="label">Año</label>
              <input className="input" type="number" value={year} onChange={(e) => setYear(e.target.value)} />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Nombre</label>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
          </div>
          {data.location && <p className="text-sm text-(--color-ink-soft)">Ubicación: {data.location}</p>}
          {error && <p className="text-sm text-(--color-rust)">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-(--color-line) p-4">
          <button type="button" onClick={onClose} className="btn btn-ghost">Cancelar</button>
          <button type="button" onClick={handleSave} disabled={saving} className="btn btn-copper gap-1.5">
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            Guardar vehículo
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main wizard ──────────────────────────────────────────────────────────────

export function QuoteWizard({
  settings,
  vehicles,
  leads,
}: {
  settings: AppSettings;
  vehicles: Pick<Vehicle, "id" | "name" | "lot">[];
  leads: Pick<LeadSafe, "id" | "full_name">[];
}) {
  const defaults = useMemo(() => defaultInputs(settings), [settings]);
  const [step, setStep] = useState(1);
  const [state, setState] = useState<WizardState>(() => initState(settings));
  const [showPreview, setShowPreview] = useState(false);
  const [showScrapedModal, setShowScrapedModal] = useState(false);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const scraping = useScrapingStore();

  const computed = useMemo(() => computeQuote(toQuoteInputs(state)), [state]);

  function set<K extends keyof WizardState>(k: K, v: WizardState[K]) {
    setState((p) => ({ ...p, [k]: v }));
  }
  function setN(k: keyof WizardState) {
    return (v: number) => setState((p) => ({ ...p, [k]: v }));
  }
  function update(updates: Partial<WizardState>) {
    setState((p) => ({ ...p, ...updates }));
  }

  // Banner when scraping completes
  const scrapingDone = scraping.status === "done" && scraping.data && !state.linkedVehicle;

  async function handleLookup() {
    const lot = extractLot(state.lotOrUrl);
    if (!lot) return;
    setLookupLoading(true);
    setLookupError(null);
    const res = await lookupVehicleByLot(lot);
    setLookupLoading(false);
    if (res.error) { setLookupError(res.error); return; }
    if (res.vehicle) {
      set("linkedVehicle", res.vehicle);
    } else {
      setLookupError(null);
      // Attempt scraping if it looks like a URL
      if (state.lotOrUrl.includes("copart.com") || state.lotOrUrl.includes("/lot/")) {
        scraping.startScraping(state.lotOrUrl);
        setLookupError("Vehículo no encontrado en BD. Iniciando importación desde Copart…");
      } else {
        setLookupError("Vehículo no encontrado. Ingresa la URL de Copart para importarlo.");
      }
    }
  }

  const isFirstStep = step === 1;
  const isFinalStep = step === 6;

  async function handleSave() {
    setSaving(true);
    setSaveError(null);
    const inputs = toQuoteInputs(state);
    await saveQuote(inputs, {
      vehicle_id: state.linkedVehicle?.id ?? null,
      lead_id: state.leadId || null,
    }).catch((e: unknown) => {
      if (e instanceof Error && e.message !== "NEXT_REDIRECT") {
        setSaveError(e.message);
      }
    });
    setSaving(false);
  }

  // ─── Step renders ──────────────────────────────────────────────────────────

  function renderStep1() {
    return (
      <div className="space-y-4">
        <div className="card p-5">
          <h2 className="mb-1 font-semibold">Vehículo (opcional)</h2>
          <p className="mb-4 text-sm text-(--color-ink-soft)">
            Ingresa el número de lote o URL de Copart para vincular la cotización a un vehículo.
          </p>
          <div className="flex gap-2">
            <input
              className="input flex-1"
              placeholder="Nro. de lote o URL de Copart…"
              value={state.lotOrUrl}
              onChange={(e) => set("lotOrUrl", e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleLookup()}
            />
            <button
              type="button"
              onClick={handleLookup}
              disabled={lookupLoading || !state.lotOrUrl.trim()}
              className="btn btn-copper gap-1.5 shrink-0"
            >
              {lookupLoading ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
              Buscar
            </button>
          </div>
          {lookupError && (
            <p className="mt-2 text-sm text-(--color-ink-soft)">{lookupError}</p>
          )}
          {scraping.status === "loading" && (
            <div className="mt-3 flex items-center gap-2 text-sm text-(--color-ink-soft)">
              <Loader2 size={13} className="animate-spin" />
              Importando datos desde Copart… puedes avanzar mientras carga.
            </div>
          )}
          {scraping.status === "error" && (
            <p className="mt-2 text-sm text-(--color-rust)">No se pudo importar el vehículo desde Copart.</p>
          )}
        </div>

        {state.linkedVehicle && (
          <div className="card p-4 flex items-center gap-3">
            {state.linkedVehicle.image_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={state.linkedVehicle.image_url} alt="" className="h-14 w-20 rounded object-cover shrink-0" />
            )}
            <div className="flex-1 min-w-0">
              <p className="font-medium truncate">{state.linkedVehicle.name}</p>
              <p className="text-sm text-(--color-ink-soft)">Lote {state.linkedVehicle.lot}</p>
            </div>
            <button
              type="button"
              onClick={() => set("linkedVehicle", null)}
              className="btn btn-ghost btn-sm"
            >
              <X size={14} />
            </button>
          </div>
        )}

        <div className="card p-5">
          <h2 className="mb-4 font-semibold">Cliente / lead (opcional)</h2>
          <select
            className="select"
            value={state.leadId}
            onChange={(e) => set("leadId", e.target.value)}
          >
            <option value="">— Ninguno —</option>
            {leads.map((l) => (
              <option key={l.id} value={l.id}>{l.full_name}</option>
            ))}
          </select>
        </div>

        {!state.linkedVehicle && !state.lotOrUrl && (
          <p className="text-sm text-(--color-ink-faint) text-center">
            Puedes agregar el lote o URL en cualquier momento desde la vista previa.
          </p>
        )}
      </div>
    );
  }

  function renderStep2() {
    const fees = computed.computed_fees;
    const transfer = computed.computed_transfer_usa;

    return (
      <div className="card p-5 space-y-1">
        <h2 className="mb-4 font-semibold">Remate, fees y transferencia</h2>
        <p className="text-xs text-(--color-ink-faint) mb-3">
          Clic para editar resultado · Doble clic en calculados para editar el %
        </p>

        {/* Spreadsheet-style rows */}
        <div className="divide-y divide-(--color-line) rounded border border-(--color-line) overflow-hidden">
          {/* Header */}
          <div className="grid grid-cols-[1fr_auto] gap-4 items-center px-3 py-1.5 bg-(--color-surface-2) text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
            <span>Concepto</span>
            <span className="w-40 text-right">Valor (USD)</span>
          </div>

          {/* Subasta */}
          <div className="grid grid-cols-[1fr_auto] gap-4 items-center px-3 py-2 bg-amber-50 dark:bg-amber-900/20">
            <span className="text-sm">Precio subasta</span>
            <div className="w-40">
              <XCell value={state.auction} onChange={setN("auction")} color="yellow" />
            </div>
          </div>

          {/* Fees */}
          <div className="grid grid-cols-[1fr_auto] gap-4 items-center px-3 py-2 bg-amber-50 dark:bg-amber-900/20">
            <span className="text-sm">
              Fees{" "}
              <span className="text-xs text-(--color-ink-faint)">({(state.fees_percent * 100).toFixed(2)}%)</span>
            </span>
            <div className="w-40">
              <XCell
                value={fees}
                onChange={(v) => update({ fees_percent: state.auction > 0 ? v / state.auction : state.fees_percent })}
                formulaValue={state.fees_percent}
                onFormulaChange={setN("fees_percent")}
                formulaHint={`${(state.fees_percent * 100).toFixed(2)}% de la subasta`}
                color="yellow"
              />
            </div>
          </div>

          {/* Transfer */}
          <div className="grid grid-cols-[1fr_auto] gap-4 items-center px-3 py-2 bg-amber-50 dark:bg-amber-900/20">
            <span className="text-sm">
              Transferencia{" "}
              <span className="text-xs text-(--color-ink-faint)">({(state.transfer_percent * 100).toFixed(2)}%)</span>
            </span>
            <div className="w-40">
              <XCell
                value={transfer}
                onChange={(v) => {
                  const base = state.auction + fees;
                  update({ transfer_percent: base > 0 ? v / base : state.transfer_percent });
                }}
                formulaValue={state.transfer_percent}
                onFormulaChange={setN("transfer_percent")}
                formulaHint={`${(state.transfer_percent * 100).toFixed(2)}% de (subasta + fees)`}
                color="yellow"
              />
            </div>
          </div>

          {/* Subtotal */}
          <div className="grid grid-cols-[1fr_auto] gap-4 items-center px-3 py-2 font-medium">
            <span className="text-sm text-(--color-ink-soft)">Subtotal remate</span>
            <span className="w-40 text-right font-mono text-sm">{fmtUsd(state.auction + fees + transfer)}</span>
          </div>
        </div>
      </div>
    );
  }

  function renderStep3() {
    const types: { key: VehicleType; label: string; icon: React.ReactNode; desc: string }[] = [
      { key: "moto", label: "Moto", icon: <span className="text-2xl">🏍️</span>, desc: "Motocicleta" },
      { key: "auto", label: "Auto", icon: <Car size={24} />, desc: "Automóvil estándar" },
      { key: "usa_chile", label: "Auto USA→Chile", icon: <ArrowRight size={24} />, desc: "Ruta vía Chile" },
      { key: "hybrid", label: "Híbrido / Eléctrico", icon: <Zap size={24} />, desc: "Con costo adicional" },
    ];

    const showDoc = state.vehicleType === "auto" || state.vehicleType === "hybrid";
    const showHybrid = state.vehicleType === "hybrid";

    return (
      <div className="space-y-4">
        <div className="card p-5">
          <h2 className="mb-4 font-semibold">Tipo de vehículo</h2>
          <div className="grid grid-cols-2 gap-3">
            {types.map(({ key, label, icon, desc }) => (
              <button
                key={key}
                type="button"
                onClick={() => set("vehicleType", key)}
                className={cn(
                  "flex flex-col items-center gap-2 rounded-lg border-2 p-4 text-center transition-colors",
                  state.vehicleType === key
                    ? "border-(--color-copper) bg-(--color-copper)/5"
                    : "border-(--color-line) hover:border-(--color-copper)/50",
                )}
              >
                <span className={state.vehicleType === key ? "text-(--color-copper)" : "text-(--color-ink-soft)"}>
                  {icon}
                </span>
                <span className="font-medium text-sm">{label}</span>
                <span className="text-xs text-(--color-ink-faint)">{desc}</span>
              </button>
            ))}
          </div>
        </div>

        {state.vehicleType && (
          <div className="card p-5">
            <h2 className="mb-4 font-semibold">Costos USA</h2>
            <p className="text-xs text-(--color-ink-faint) mb-3">Clic para editar</p>
            <div className="divide-y divide-(--color-line) rounded border border-(--color-line) overflow-hidden">
              <div className="grid grid-cols-[1fr_auto] gap-4 items-center px-3 py-1.5 bg-(--color-surface-2) text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                <span>Concepto</span>
                <span className="w-40 text-right">USD</span>
              </div>
              {[
                { k: "crane" as const, label: "Grúa" },
                { k: "transport" as const, label: "Transporte USA" },
                { k: "commission" as const, label: "Comisión" },
                ...(showDoc ? [{ k: "documentation" as const, label: "Documentación de ingreso" }] : []),
                ...(showHybrid ? [{ k: "hybrid_export_cost" as const, label: "Costo híbrido / eléctrico" }] : []),
              ].map(({ k, label }) => (
                <div key={k} className="grid grid-cols-[1fr_auto] gap-4 items-center px-3 py-2 bg-emerald-50 dark:bg-emerald-900/20">
                  <span className="text-sm">{label}</span>
                  <div className="w-40">
                    <XCell value={state[k] as number} onChange={setN(k)} color="green" />
                  </div>
                </div>
              ))}
              <div className="grid grid-cols-[1fr_auto] gap-4 items-center px-3 py-2 font-medium">
                <span className="text-sm text-(--color-ink-soft)">Subtotal USA</span>
                <span className="w-40 text-right font-mono text-sm">
                  {fmtUsd(
                    state.crane +
                      state.transport +
                      state.commission +
                      (showDoc ? state.documentation : 0) +
                      (showHybrid ? state.hybrid_export_cost : 0),
                  )}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  function renderStep4() {
    return (
      <div className="space-y-4">
        <div className="card p-5">
          <h2 className="mb-4 font-semibold">CIF e impuestos bolivianos</h2>
          <p className="text-xs text-(--color-ink-faint) mb-3">
            Clic para editar resultado · Doble clic en %'s para editar la tasa
          </p>

          <div className="space-y-4">
            {/* FOB / MSRP */}
            <div>
              <label className="label">FOB / MSRP (USD)</label>
              <XCell value={state.fob_or_msrp} onChange={setN("fob_or_msrp")} color="yellow" />
            </div>

            {/* Factor DP */}
            <div>
              <label className="label">Factor DP de gasolina</label>
              <XCell
                value={state.gasoline_dp_factor}
                onChange={setN("gasoline_dp_factor")}
                format="raw"
                inputStep={0.01}
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {DP_BY_YEAR.map(({ year, factor }) => (
                  <button
                    key={year}
                    type="button"
                    onClick={() => set("gasoline_dp_factor", factor)}
                    className={cn(
                      "rounded border px-2 py-0.5 text-xs transition-colors",
                      state.gasoline_dp_factor === factor
                        ? "border-(--color-copper) bg-(--color-copper)/10 text-(--color-copper)"
                        : "border-(--color-line) hover:border-(--color-copper)/50",
                    )}
                    title={`Factor ${factor} para vehículos ${year}`}
                  >
                    {year}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-xs text-(--color-ink-faint)">
                FOB base: {fmtUsd(state.fob_or_msrp * state.gasoline_dp_factor)}
              </p>
            </div>

            {/* Tax rates */}
            <div className="divide-y divide-(--color-line) rounded border border-(--color-line) overflow-hidden">
              <div className="grid grid-cols-[1fr_auto_auto] gap-3 items-center px-3 py-1.5 bg-(--color-surface-2) text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                <span>Impuesto</span>
                <span className="w-28 text-right">Tasa</span>
                <span className="w-32 text-right">Monto (USD)</span>
              </div>
              {[
                { k: "ga_percent" as const, label: "GA (Gravamen)", value: computed.computed_tax_ga },
                { k: "ice_percent" as const, label: "ICE", value: computed.computed_tax_ice },
                { k: "iva_percent" as const, label: "IVA importación", value: computed.computed_tax_iva },
              ].map(({ k, label, value }) => (
                <div key={k} className="grid grid-cols-[1fr_auto_auto] gap-3 items-center px-3 py-2">
                  <span className="text-sm">{label}</span>
                  <div className="w-28">
                    <XCell
                      value={state[k]}
                      onChange={setN(k)}
                      format="pct"
                      formulaValue={state[k]}
                      onFormulaChange={setN(k)}
                      inputStep={0.001}
                    />
                  </div>
                  <span className="w-32 text-right font-mono text-sm">{fmtUsd(value)}</span>
                </div>
              ))}
              <div className="grid grid-cols-[1fr_auto_auto] gap-3 items-center px-3 py-2 font-medium">
                <span className="text-sm text-(--color-ink-soft)">Total impuestos</span>
                <div className="w-28" />
                <span className="w-32 text-right font-mono text-sm">{fmtUsd(computed.computed_tax_total)}</span>
              </div>
            </div>

            {/* Policy summary */}
            <div className="rounded border border-(--color-line) px-3 py-2 flex items-center justify-between">
              <span className="text-sm text-(--color-ink-soft)">Póliza / despacho</span>
              <span className="font-mono text-sm">{fmtUsd(computed.computed_policy)}</span>
            </div>
            <p className="text-xs text-(--color-ink-faint)">
              CIF base imponible: {fmtUsd(computed.computed_cif)}
            </p>
          </div>
        </div>

        {/* Advanced */}
        <div className="card overflow-hidden">
          <button
            type="button"
            onClick={() => setAdvancedOpen((v) => !v)}
            className="flex w-full items-center justify-between p-4 text-left"
          >
            <span className="font-semibold text-sm">Configuración avanzada</span>
            {advancedOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
          {advancedOpen && (
            <div className="border-t border-(--color-line) p-4 space-y-4">
              <p className="text-xs text-(--color-ink-faint)">
                Valores base de Configuración. Modifícalos solo para esta cotización.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  { k: "flete" as const, label: "Flete marítimo (USD)" },
                  { k: "sure_percent" as const, label: "% Seguro", fmt: "pct" as const },
                  { k: "gto_pto" as const, label: "Gastos PTO (USD)" },
                  { k: "gto_garage" as const, label: "Gastos garaje (USD)" },
                  { k: "utility" as const, label: "Utilidad (USD)" },
                ].map(({ k, label, fmt }) => (
                  <div key={k}>
                    <label className="label">{label}</label>
                    <XCell value={state[k] as number} onChange={setN(k)} format={fmt ?? "usd"} inputStep={fmt === "pct" ? 0.001 : 1} />
                  </div>
                ))}
              </div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">Póliza / despacho (USD)</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  { k: "policy_garage_invoice" as const, label: "Factura garaje" },
                  { k: "policy_agencia" as const, label: "Agencia" },
                  { k: "policy_gas_and_sao" as const, label: "Gas y SAO" },
                  { k: "policy_sales_invoice" as const, label: "Factura ventas" },
                  { k: "policy_storage" as const, label: "Almacenaje" },
                ].map(({ k, label }) => (
                  <div key={k}>
                    <label className="label">{label}</label>
                    <XCell value={state[k]} onChange={setN(k)} />
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() =>
                  update({
                    flete: defaults.flete,
                    sure_percent: defaults.sure_percent,
                    gto_pto: defaults.gto_pto,
                    gto_garage: defaults.gto_garage,
                    utility: defaults.utility,
                    policy_garage_invoice: defaults.policy_garage_invoice,
                    policy_agencia: defaults.policy_agencia,
                    policy_gas_and_sao: defaults.policy_gas_and_sao,
                    policy_sales_invoice: defaults.policy_sales_invoice,
                    policy_storage: defaults.policy_storage,
                  })
                }
                className="btn btn-ghost btn-sm gap-1.5"
              >
                <RotateCcw size={12} />
                Restablecer
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  function renderStep5() {
    return (
      <div className="card p-5 space-y-4">
        <h2 className="mb-1 font-semibold">Tipo de cambio</h2>
        <p className="text-sm text-(--color-ink-soft)">Clic para editar</p>

        <div className="divide-y divide-(--color-line) rounded border border-(--color-line) overflow-hidden">
          <div className="grid grid-cols-[1fr_auto] gap-4 items-center px-3 py-1.5 bg-(--color-surface-2) text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
            <span>Tipo de cambio</span>
            <span className="w-40 text-right">BOB / USD</span>
          </div>
          {[
            { k: "official_dollar" as const, label: "Dólar oficial" },
            { k: "blue_dollar" as const, label: "Dólar paralelo" },
          ].map(({ k, label }) => (
            <div key={k} className="grid grid-cols-[1fr_auto] gap-4 items-center px-3 py-2 bg-amber-50 dark:bg-amber-900/20">
              <span className="text-sm">{label}</span>
              <div className="w-40">
                <XCell value={state[k]} onChange={setN(k)} format="raw" inputStep={0.01} color="yellow" />
              </div>
            </div>
          ))}
        </div>

        <div className="rounded-lg bg-(--color-surface-2) p-4 space-y-1 text-sm">
          <div className="flex justify-between">
            <span className="text-(--color-ink-soft)">Total (USD directo)</span>
            <span className="tabular font-medium">{fmtUsd(computed.computed_total_usd)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-(--color-ink-soft)">En Bs (oficial)</span>
            <span className="tabular font-medium">{fmtBob(computed.computed_total_bob)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-(--color-ink-soft)">USD (paralelo)</span>
            <span className="tabular font-medium">{fmtUsd(computed.computed_total_usd_blue)}</span>
          </div>
        </div>
      </div>
    );
  }

  function renderFinal() {
    return (
      <div className="space-y-4">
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
                Vehículo: <span className="font-medium text-foreground">{state.linkedVehicle.name}</span> · Lote {state.linkedVehicle.lot}
              </p>
            )}
            {state.leadId && (
              <p className="text-sm text-(--color-ink-soft)">
                Cliente: <span className="font-medium text-foreground">{leads.find((l) => l.id === state.leadId)?.full_name}</span>
              </p>
            )}
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="btn btn-copper w-full gap-1.5"
            >
              {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              Guardar cotización
            </button>
            {saveError && <p className="text-sm text-(--color-rust)">{saveError}</p>}
          </div>
        </div>

        {/* Final editable summary */}
        <div className="card p-5">
          <h2 className="mb-3 font-semibold">Desglose completo (editable)</h2>
          <p className="text-xs text-(--color-ink-faint) mb-3">
            Clic para editar · Doble clic en calculados para editar el %
          </p>
          <div className="divide-y divide-(--color-line)">
            {[
              { label: "Subasta", v: state.auction, k: "auction" as const },
              { label: `Fees (${(state.fees_percent * 100).toFixed(1)}%)`, v: computed.computed_fees, computed: true, fk: "fees_percent" as const, backCalc: (v: number) => ({ fees_percent: state.auction > 0 ? v / state.auction : state.fees_percent }) },
              { label: `Transferencia (${(state.transfer_percent * 100).toFixed(1)}%)`, v: computed.computed_transfer_usa, computed: true, fk: "transfer_percent" as const, backCalc: (v: number) => ({ transfer_percent: (state.auction + computed.computed_fees) > 0 ? v / (state.auction + computed.computed_fees) : state.transfer_percent }) },
              { label: "Grúa", v: state.crane, k: "crane" as const },
              { label: "Transporte USA", v: state.transport, k: "transport" as const },
              { label: "Comisión", v: state.commission, k: "commission" as const },
              ...(state.vehicleType === "auto" || state.vehicleType === "hybrid" ? [{ label: "Documentación", v: state.documentation, k: "documentation" as const }] : []),
              ...(state.vehicleType === "hybrid" ? [{ label: "Costo híbrido/eléctrico", v: state.hybrid_export_cost, k: "hybrid_export_cost" as const }] : []),
              { label: "CIF (base)", v: computed.computed_cif, readonly: true },
              { label: "GA", v: computed.computed_tax_ga, readonly: true },
              { label: "ICE", v: computed.computed_tax_ice, readonly: true },
              { label: "IVA importación", v: computed.computed_tax_iva, readonly: true },
              { label: "Póliza / despacho", v: computed.computed_policy, readonly: true },
            ].map((row, i) => (
              <div key={i} className="flex items-center justify-between py-1.5 gap-4">
                <span className="text-sm text-(--color-ink-soft) flex-1">{row.label}</span>
                <div className="w-36">
                  {"readonly" in row && row.readonly ? (
                    <span className="block text-right font-mono text-sm px-3 py-1">{fmtUsd(row.v)}</span>
                  ) : "computed" in row && row.computed && row.backCalc ? (
                    <XCell
                      value={row.v}
                      onChange={(v) => update(row.backCalc!(v))}
                      formulaValue={state[row.fk!]}
                      onFormulaChange={setN(row.fk!)}
                    />
                  ) : (
                    <XCell value={row.v} onChange={setN(row.k!)} />
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ─── Render ────────────────────────────────────────────────────────────────

  const stepContent = [
    renderStep1,
    renderStep2,
    renderStep3,
    renderStep4,
    renderStep5,
  ];

  return (
    <div className="space-y-5">
      {/* Scraped vehicle banner */}
      {scrapingDone && (
        <button
          type="button"
          onClick={() => setShowScrapedModal(true)}
          className="flex w-full items-center gap-3 rounded-lg border border-(--color-copper) bg-(--color-copper)/5 px-4 py-3 text-left transition-colors hover:bg-(--color-copper)/10"
        >
          <FileText size={16} className="text-(--color-copper) shrink-0" />
          <span className="text-sm font-medium text-(--color-copper)">
            Vehículo listo para revisar — clic para ver datos importados
          </span>
          <ChevronRight size={14} className="ml-auto text-(--color-copper) shrink-0" />
        </button>
      )}

      {/* Step bar (only for steps 1–5) */}
      {!isFinalStep && (
        <StepBar current={step} onPreview={() => setShowPreview(true)} />
      )}

      {/* Step content */}
      {isFinalStep ? renderFinal() : stepContent[step - 1]?.()}

      {/* Navigation */}
      {!isFinalStep && (
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            disabled={isFirstStep}
            className="btn btn-ghost gap-1.5"
          >
            <ChevronLeft size={15} />
            Atrás
          </button>

          <button
            type="button"
            onClick={() => setStep((s) => s + 1)}
            className="btn btn-copper gap-1.5"
          >
            {step === 5 ? "Revisar y guardar" : "Siguiente"}
            <ChevronRight size={15} />
          </button>
        </div>
      )}

      {/* Back from final */}
      {isFinalStep && (
        <button
          type="button"
          onClick={() => setStep(5)}
          className="btn btn-ghost gap-1.5"
        >
          <ChevronLeft size={15} />
          Volver a editar
        </button>
      )}

      {/* Preview modal */}
      {showPreview && (
        <PreviewModal
          state={state}
          computed={computed}
          leads={leads}
          onUpdate={update}
          onClose={() => setShowPreview(false)}
        />
      )}

      {/* Scraped vehicle modal */}
      {showScrapedModal && scraping.data && (
        <ScrapedVehicleModal
          lot={extractLot(state.lotOrUrl)}
          data={scraping.data}
          onSave={(vehicle) => {
            set("linkedVehicle", vehicle);
            setShowScrapedModal(false);
            scraping.reset();
          }}
          onClose={() => setShowScrapedModal(false)}
        />
      )}
    </div>
  );
}
