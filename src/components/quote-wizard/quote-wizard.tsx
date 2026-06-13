"use client";

import { useState, useMemo, useRef, useCallback, useEffect } from "react";
import { ChevronDown, ChevronUp, Loader2, RotateCcw, Save } from "lucide-react";
import { computeQuote } from "@/lib/quote";
import { fmtUsd, fmtBob, cn } from "@/lib/utils";
import type { AppSettings, LeadSafe, Vehicle } from "@/types/database";
import { useScrapingStore } from "@/lib/stores/scraping-store";
import {
  saveQuote,
  searchVehicles,
  lookupVehicleByLot,
  createVehicleFromScrapedData,
  fetchVehicleById,
} from "@/app/(app)/cotizaciones/nuevo/actions";
import type { VehicleFormDefaults } from "@/components/vehicle-form-cards";
import { initState, makeDefaults, toQuoteInputs, extractLot } from "./utils";
import type {
  LinkedVehicle,
  VehicleType,
  WizardPrefill,
  WizardState,
} from "./types";
import { ScrapedVehicleModal } from "./ScrapedVehicleModal";
import { TransportModal } from "./TransportModal";
import { FobModal } from "./FobModal";
import { TaxModal } from "./TaxModal";
import { VehicleSection, isAuctionUrl } from "./VehicleSection";
import { LeadCombobox } from "./LeadCombobox";
import { XCell } from "./XCell";
import { DP_BY_YEAR, DP_BY_YEAR_MOTO } from "./const";

const VEHICLE_TYPES: { key: VehicleType; label: string }[] = [
  { key: "moto", label: "Moto" },
  { key: "auto", label: "Auto Gasolina" },
  { key: "usa_chile", label: "USA → Chile" },
  { key: "hybrid", label: "Híbrido / Eléctrico" },
];

export function QuoteWizard({
  settings,
  vehicles: _vehicles,
  leads: _leads,
  prefill,
}: {
  settings: AppSettings;
  vehicles: Pick<Vehicle, "id" | "name" | "lot">[];
  leads: Pick<LeadSafe, "id" | "full_name">[];
  prefill?: WizardPrefill;
}) {
  const defaults = useMemo(() => makeDefaults(settings), [settings]);
  const [state, setState] = useState<WizardState>(() => ({
    ...initState(settings),
    ...prefill?.state,
  }));
  const [selectedLead, setSelectedLead] = useState<{
    id: string;
    name: string;
  } | null>(prefill?.lead ?? null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [showScrapedModal, setShowScrapedModal] = useState(false);
  const [showManualModal, setShowManualModal] = useState(false);
  const [pendingAuctionUrl, setPendingAuctionUrl] = useState<string | null>(
    null,
  );
  const [searchResults, setSearchResults] = useState<
    Pick<Vehicle, "id" | "lot" | "name" | "image_url">[]
  >([]);
  const [isSearching, setIsSearching] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editDefaults, setEditDefaults] = useState<VehicleFormDefaults | null>(null);
  const [editLoading, setEditLoading] = useState(false);
  const [showTransportModal, setShowTransportModal] = useState(false);
  const [showFobModal, setShowFobModal] = useState(false);
  const [showTaxModal, setShowTaxModal] = useState(false);
  const autoSavingRef = useRef(false);

  const scraping = useScrapingStore();
  const computed = useMemo(() => computeQuote(toQuoteInputs(state)), [state]);

  function update(updates: Partial<WizardState>) {
    setState((p) => ({ ...p, ...updates }));
  }

  // ── Derived flags ──────────────────────────────────────────────────────────
  const showDoc =
    state.vehicleType === "auto" || state.vehicleType === "hybrid";
  const showHybrid = state.vehicleType === "hybrid";
  const showPolicy = state.vehicleType !== "usa_chile";
  const isUsaChile = state.vehicleType === "usa_chile";

  // ── Advanced section ───────────────────────────────────────────────────────
  const advancedModified =
    state.flete !== defaults.flete ||
    state.sure_percent !== defaults.sure_percent ||
    state.gto_pto !== defaults.gto_pto ||
    state.gto_garage !== defaults.gto_garage ||
    state.utility !== defaults.utility ||
    // state.ga_percent !== defaults.ga_percent ||
    // state.ice_percent !== defaults.ice_percent ||
    // state.iva_percent !== defaults.iva_percent ||
    (showPolicy &&
      (state.policy_garage_invoice !== defaults.policy_garage_invoice ||
        state.policy_agencia !== defaults.policy_agencia ||
        state.policy_gas_and_sao !== defaults.policy_gas_and_sao ||
        state.policy_sales_invoice !== defaults.policy_sales_invoice ||
        state.policy_storage !== defaults.policy_storage));

  function resetAdvanced() {
    update({
      flete: defaults.flete,
      sure_percent: defaults.sure_percent,
      gto_pto: defaults.gto_pto,
      gto_garage: defaults.gto_garage,
      utility: defaults.utility,
      ga_percent: defaults.ga_percent,
      ice_percent: defaults.ice_percent,
      iva_percent: defaults.iva_percent,
      policy_garage_invoice: defaults.policy_garage_invoice,
      policy_agencia: defaults.policy_agencia,
      policy_gas_and_sao: defaults.policy_gas_and_sao,
      policy_sales_invoice: defaults.policy_sales_invoice,
      policy_storage: defaults.policy_storage,
    });
  }

  // ── Vehicle section ────────────────────────────────────────────────────────
  const scrapingDone =
    scraping.status === "done" && scraping.data != null && !state.linkedVehicle;

  // Auto-guardar vehículo al terminar el scraping
  useEffect(() => {
    if (!scrapingDone || autoSavingRef.current) return;
    autoSavingRef.current = true;
    const lot = extractLot(state.lotOrUrl);
    const sourceUrl = state.lotOrUrl.includes("://") ? state.lotOrUrl : undefined;
    const data = scraping.data!;
    createVehicleFromScrapedData(lot, data, sourceUrl).then((res) => {
      autoSavingRef.current = false;
      if (res.error || !res.id) {
        setShowScrapedModal(true);
        return;
      }
      const vehicle: LinkedVehicle = {
        id: res.id,
        lot,
        name: data.name ?? "",
        image_url: data.images?.[0] ?? null,
      };
      update({ linkedVehicle: vehicle, title: vehicle.name, lotOrUrl: vehicle.lot });
      scraping.reset();
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrapingDone]);

  async function handleEditVehicle() {
    if (!state.linkedVehicle) return;
    setEditLoading(true);
    const res = await fetchVehicleById(state.linkedVehicle.id);
    setEditLoading(false);
    if (res.error) return;
    setEditDefaults(res as VehicleFormDefaults);
    setShowEditModal(true);
  }

  const runSearch = useCallback(async (query: string) => {
    setIsSearching(true);
    const { vehicles } = await searchVehicles(query);
    setSearchResults(vehicles);
    setIsSearching(false);
  }, []);

  function handleTitleChange(value: string) {
    update({ title: value });
    if (searchTimer.current) clearTimeout(searchTimer.current);

    if (isAuctionUrl(value)) {
      update({ lotOrUrl: value, title: value });
      setSearchResults([]);

      const lot = extractLot(value);
      if (/^\d{6,}$/.test(lot)) {
        setIsSearching(true);
        lookupVehicleByLot(lot).then(({ vehicle }) => {
          setIsSearching(false);
          if (vehicle) {
            update({ linkedVehicle: vehicle, title: vehicle.name, lotOrUrl: vehicle.lot });
            setPendingAuctionUrl(null);
          } else {
            setPendingAuctionUrl(value);
          }
        });
      } else {
        setIsSearching(false);
        setPendingAuctionUrl(value);
      }
      return;
    }

    setPendingAuctionUrl(null);

    if (value.trim().length >= 2) {
      setIsSearching(true);
      searchTimer.current = setTimeout(() => runSearch(value.trim()), 300);
    } else {
      setSearchResults([]);
      setIsSearching(false);
    }
  }

  function handleSelectVehicle(vehicle: LinkedVehicle) {
    update({
      title: vehicle.name,
      linkedVehicle: vehicle,
      lotOrUrl: vehicle.lot,
    });
    setSearchResults([]);
    setPendingAuctionUrl(null);
  }

  function handleStartScraping() {
    if (!pendingAuctionUrl) return;
    setPendingAuctionUrl(null);
    scraping.startScraping(pendingAuctionUrl);
  }

  function handleOpenManual() {
    setPendingAuctionUrl(null);
    setShowManualModal(true);
  }

  // ── Save ───────────────────────────────────────────────────────────────────
  async function handleSave() {
    setSaving(true);
    setSaveError(null);
    const referenceUrl =
      !state.linkedVehicle && state.lotOrUrl.includes("://")
        ? state.lotOrUrl
        : null;
    await saveQuote(toQuoteInputs(state), {
      vehicle_id: state.linkedVehicle?.id ?? null,
      lead_id: state.leadId || null,
      vehicle_type: state.vehicleType,
      reference_url: referenceUrl,
      kind: state.kind,
      invoice_number:
        state.kind === "final" && state.invoice_number
          ? state.invoice_number
          : null,
      invoice_url:
        state.kind === "final" && state.invoice_url ? state.invoice_url : null,
      invoice_amount_usd:
        state.kind === "final" ? (state.invoice_amount_usd ?? null) : null,
      invoice_date:
        state.kind === "final" && state.invoice_date
          ? state.invoice_date
          : null,
      title: state.title || null,
    }).catch((e: unknown) => {
      if (e instanceof Error && e.message !== "NEXT_REDIRECT") {
        setSaveError(e.message);
      }
    });
    setSaving(false);
  }

  // ── Helpers ────────────────────────────────────────────────────────────────
  const fees = computed.computed_fees;
  const transfer = computed.computed_transfer_usa;

  const totalCard = (
    <div className="card p-4 bg-(--color-ink) p-5 text-(--color-paper)">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Total USD
          </p>

          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {fmtUsd(computed.computed_total_usd_blue)}
          </p>
        </div>

        <div>
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Aprox. Bs
          </p>

          <p className="mt-1 text-lg font-medium tabular-nums">
            {fmtBob(computed.computed_total_bob)}
          </p>
        </div>
      </div>

      {computed.computed_participation_guarantee > 0 && (
        <div className="mt-3 flex items-center justify-between rounded-md bg-amber-50 px-2.5 py-1.5 text-xs dark:bg-amber-900/20">
          <span className="text-amber-700">Garantía (15%)</span>

          <span className="font-medium tabular-nums text-amber-800">
            {fmtUsd(computed.computed_participation_guarantee)}
          </span>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* ── Formulario principal ─────────────────────────────────────────── */}
      <div className="card p-5">
        <VehicleSection
          title={state.title}
          linkedVehicle={state.linkedVehicle}
          searchResults={searchResults}
          isSearching={isSearching}
          pendingAuctionUrl={pendingAuctionUrl}
          scrapingDone={scrapingDone}
          scrapingStatus={scraping.status}
          onTitleChange={handleTitleChange}
          onSelectVehicle={handleSelectVehicle}
          onStartScraping={handleStartScraping}
          onOpenManual={handleOpenManual}
          onUnlinkVehicle={() => update({ linkedVehicle: null, lotOrUrl: "" })}
          onEditVehicle={handleEditVehicle}
          onShowScrapedModal={() => setShowScrapedModal(true)}
          onSaveTitleOnly={() => update({ linkedVehicle: null })}
        />

        <div className="grid gap-6 md:grid-cols-2 mt-4">
          {/* Columna izquierda: referencia CIF */}
          <div className="flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                Referencia / CIF
              </p>

              {/* Tipos de cambio */}
              <div className="grid grid-cols-2 gap-3">
                {(
                  [
                    {
                      k: "official_dollar" as const,
                      label: "Dólar oficial (Bs)",
                      def: defaults.official_dollar,
                    },
                    {
                      k: "blue_dollar" as const,
                      label: "Dólar paralelo (Bs)",
                      def: defaults.blue_dollar,
                    },
                  ] as const
                ).map(({ k, label, def }) => (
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

              {/* FOB / MSRP */}
              {!isUsaChile && (
                <XCell
                  label="VALOR TABLA (FOB o MSRP)"
                  value={state.fob_or_msrp}
                  onChange={(v) => update({ fob_or_msrp: v })}
                  color="yellow"
                  onHelp={() => setShowFobModal(true)}
                />
              )}

              {/* Factor DP */}
              {!isUsaChile && (
                <div>
                  <XCell
                    label={
                      state.vehicleType === "moto"
                        ? "FACTOR DP GASOLINA MOTO"
                        : "FACTOR DP GASOLINA"
                    }
                    value={state.gasoline_dp_factor}
                    onChange={(v) => update({ gasoline_dp_factor: v })}
                    defaultValue={defaults.gasoline_dp_factor}
                    format="raw"
                    inputStep={0.01}
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {(state.vehicleType === "moto"
                      ? DP_BY_YEAR_MOTO
                      : DP_BY_YEAR
                    ).map(({ year, factor }) => (
                      <button
                        key={year}
                        type="button"
                        onClick={() => update({ gasoline_dp_factor: factor })}
                        className={cn(
                          "rounded border px-2 py-0.5 text-xs transition-colors",
                          state.gasoline_dp_factor === factor
                            ? "border-(--color-copper) bg-(--color-copper)/10 text-(--color-copper)"
                            : "border-(--color-line) hover:border-(--color-copper)/50",
                        )}
                        title={`Factor ${factor}`}
                      >
                        {year}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Total — visible aquí solo en desktop */}
            <div className="hidden md:block">{totalCard}</div>
          </div>

          {/* Columna derecha: remate y costos USA */}
          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
              Remate y costos USA
            </p>

            {/* Subasta */}
            <XCell
              label="Remate Aproximado"
              value={state.auction}
              onChange={(v) => update({ auction: v })}
              color="yellow"
            />

            {/* Fees */}
            <XCell
              label="Fees / Tarifa USA"
              value={fees}
              onChange={(v) =>
                update({
                  fees_percent:
                    state.auction > 0 ? v / state.auction : state.fees_percent,
                })
              }
              defaultValue={state.auction * defaults.fees_percent}
              formulaValue={state.fees_percent}
              onFormulaChange={(v) => update({ fees_percent: v })}
              formulaHint={`Editar % · ahora: ${(state.fees_percent * 100).toFixed(2)}% de la subasta`}
              formulaFormat="pct"
              color="yellow"
            />

            {/* Transferencia */}
            <XCell
              label="Transferencia a USA"
              value={transfer}
              onChange={(v) => {
                const base = state.auction + fees;
                update({
                  transfer_percent:
                    base > 0 ? v / base : state.transfer_percent,
                });
              }}
              defaultValue={(state.auction + fees) * defaults.transfer_percent}
              formulaValue={state.transfer_percent}
              onFormulaChange={(v) => update({ transfer_percent: v })}
              formulaHint={`Editar % · ahora: ${(state.transfer_percent * 100).toFixed(2)}% de (subasta + fees)`}
              formulaFormat="pct"
              color="yellow"
            />

            {/* Tipo de vehículo */}
            <div>
              <p className="mb-1.5 text-xs font-medium text-(--color-ink-soft)">
                Tipo de vehículo
              </p>
              <div className="flex flex-wrap gap-2">
                {VEHICLE_TYPES.map(({ key, label }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      const nextHasDoc = key === "auto" || key === "hybrid";
                      const nextHasHybrid = key === "hybrid";
                      const nextIsMoto = key === "moto";
                      const prevIsMoto = state.vehicleType === "moto";
                      let nextDpFactor = state.gasoline_dp_factor;
                      if (nextIsMoto !== prevIsMoto) {
                        const srcTable = prevIsMoto
                          ? DP_BY_YEAR_MOTO
                          : DP_BY_YEAR;
                        const dstTable = nextIsMoto
                          ? DP_BY_YEAR_MOTO
                          : DP_BY_YEAR;
                        const matched = srcTable.find(
                          (e) => e.factor === state.gasoline_dp_factor,
                        );
                        const year = matched?.year;
                        nextDpFactor =
                          (year
                            ? dstTable.find((e) => e.year === year)?.factor
                            : undefined) ?? dstTable[0].factor;
                      }
                      update({
                        vehicleType: key,
                        gasoline_dp_factor: nextDpFactor,
                        documentation: nextHasDoc ? defaults.documentation : 0,
                        hybrid_export_cost: nextHasHybrid
                          ? defaults.hybrid_export_cost
                          : 0,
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
            </div>

            {/* Costos específicos del tipo */}
            <div className="grid grid-cols-2 gap-3">
              <XCell
                label="Grúa"
                value={state.crane}
                onChange={(v) => update({ crane: v })}
                color="green"
              />
              <XCell
                label="Transporte"
                value={state.transport}
                onChange={(v) => update({ transport: v })}
                color="green"
                onHelp={() => setShowTransportModal(true)}
              />
              <XCell
                label="Comisión"
                value={state.commission}
                onChange={(v) => update({ commission: v })}
                defaultValue={defaults.commission}
                color="green"
              />
              {showDoc && (
                <XCell
                  label="Documentacion de ingreso"
                  value={state.documentation}
                  onChange={(v) => update({ documentation: v })}
                  defaultValue={defaults.documentation}
                  color="green"
                />
              )}
              {showHybrid && (
                <XCell
                  label="Costo Export. Hybrid\electric"
                  value={state.hybrid_export_cost}
                  onChange={(v) => update({ hybrid_export_cost: v })}
                  defaultValue={defaults.hybrid_export_cost}
                  color="green"
                />
              )}
            </div>

            {/* Impuestos + Póliza — editar ajusta fob_or_msrp */}
            {showPolicy && (
              <XCell
                label="Póliza (USD)"
                value={computed.computed_policy + computed.computed_tax_total}
                onChange={(newTotal) => {
                  const T =
                    state.ga_percent +
                    (1 + state.ga_percent) *
                      (state.ice_percent + state.iva_percent);
                  if (T <= 0 || state.gasoline_dp_factor <= 0) return;
                  const targetCif = (newTotal - computed.computed_policy) / T;
                  const cifFixed =
                    state.flete +
                    state.gto_pto +
                    state.gto_garage +
                    state.utility;
                  const newFobMsrp =
                    (targetCif - cifFixed) /
                    (1 + state.sure_percent) /
                    state.gasoline_dp_factor;
                  if (newFobMsrp >= 0) update({ fob_or_msrp: newFobMsrp });
                }}
                color="yellow"
              />
            )}
          </div>
        </div>

        {/* Impuestos */}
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
              onHelp={() => setShowTaxModal(true)}
            />
            <XCell
              label="IVA %"
              value={state.iva_percent}
              onChange={(v) => update({ iva_percent: v })}
              defaultValue={defaults.iva_percent}
              format="pct"
              inputStep={0.001}
              formulaValue={computed.computed_tax_iva}
              onFormulaChange={(v) => {
                const base = computed.computed_cif + computed.computed_tax_ga;
                update({
                  iva_percent: base > 0 ? v / base : state.iva_percent,
                });
              }}
              formulaFormat="usd"
              formulaHint="Editar monto IVA en USD (recalcula el %)"
              onHelp={() => setShowTaxModal(true)}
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
              onFormulaChange={(v) => {
                const base = computed.computed_cif + computed.computed_tax_ga;
                update({
                  ice_percent: base > 0 ? v / base : state.ice_percent,
                });
              }}
              formulaFormat="usd"
              formulaHint="Editar monto ICE en USD (recalcula el %)"
              onHelp={() => setShowTaxModal(true)}
            />
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2 rounded bg-(--color-surface-2) px-3 py-2 text-xs text-(--color-ink-soft)">
            <span>
              GA:{" "}
              <span className="font-mono">
                {fmtUsd(computed.computed_tax_ga)}
              </span>
            </span>
            <span>
              ICE:{" "}
              <span className="font-mono">
                {fmtUsd(computed.computed_tax_ice)}
              </span>
            </span>
            <span>
              IVA:{" "}
              <span className="font-mono">
                {fmtUsd(computed.computed_tax_iva)}
              </span>
            </span>
          </div>
        </div>

        {/* Total — al final, solo en mobile */}
        <div className="mt-6 md:hidden">{totalCard}</div>
      </div>

      {/* ── Configuración avanzada ───────────────────────────────────────── */}
      <div className="card overflow-hidden">
        <button
          type="button"
          onClick={() => setAdvancedOpen((v) => !v)}
          className="flex w-full items-center justify-between px-5 py-4 text-left"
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
          <div className="space-y-6 border-t border-(--color-line) p-5">
            <p className="text-xs text-(--color-ink-faint)">
              Valores derivados de Configuración. Clic edita el monto · doble
              clic edita el %.
            </p>
            {/* CIF */}
            <div>
              <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                Componentes CIF
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <XCell
                  label="Flete marítimo (USD)"
                  value={state.flete}
                  onChange={(v) => update({ flete: v })}
                  defaultValue={defaults.flete}
                />
                <XCell
                  label="% Seguro"
                  value={state.sure_percent}
                  onChange={(v) => update({ sure_percent: v })}
                  defaultValue={defaults.sure_percent}
                  format="pct"
                  inputStep={0.001}
                />
                <XCell
                  label="Gastos PTO (USD)"
                  value={state.gto_pto}
                  onChange={(v) => update({ gto_pto: v })}
                  defaultValue={defaults.gto_pto}
                />
                <XCell
                  label="Gastos garaje (USD)"
                  value={state.gto_garage}
                  onChange={(v) => update({ gto_garage: v })}
                  defaultValue={defaults.gto_garage}
                />
                <XCell
                  label="Utilidad (USD)"
                  value={state.utility}
                  onChange={(v) => update({ utility: v })}
                  defaultValue={defaults.utility}
                />
              </div>
              <div className="mt-2 flex items-center justify-between rounded bg-(--color-surface-2) px-3 py-2 text-xs text-(--color-ink-soft)">
                <span>CIF (base imponible)</span>
                <span className="font-mono font-medium">
                  {fmtUsd(computed.computed_cif)}
                </span>
              </div>
            </div>

            {/* Póliza */}
            {showPolicy && (
              <div>
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                  Póliza
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <XCell
                    label="Factura garaje"
                    value={state.policy_garage_invoice}
                    onChange={(v) => update({ policy_garage_invoice: v })}
                    defaultValue={defaults.policy_garage_invoice}
                  />
                  <XCell
                    label="Agencia"
                    value={state.policy_agencia}
                    onChange={(v) => update({ policy_agencia: v })}
                    defaultValue={defaults.policy_agencia}
                  />
                  <XCell
                    label="Gas y SAO"
                    value={state.policy_gas_and_sao}
                    onChange={(v) => update({ policy_gas_and_sao: v })}
                    defaultValue={defaults.policy_gas_and_sao}
                  />
                  <XCell
                    label="Factura ventas"
                    value={state.policy_sales_invoice}
                    onChange={(v) => update({ policy_sales_invoice: v })}
                    defaultValue={defaults.policy_sales_invoice}
                  />
                  <XCell
                    label="Almacenaje"
                    value={state.policy_storage}
                    onChange={(v) => update({ policy_storage: v })}
                    defaultValue={defaults.policy_storage}
                  />
                </div>
                <div className="mt-2 flex items-center justify-between rounded bg-(--color-surface-2) px-3 py-2 text-xs text-(--color-ink-soft)">
                  <span>Total póliza</span>
                  <span className="font-mono font-medium">
                    {fmtUsd(computed.computed_policy)}
                  </span>
                </div>
              </div>
            )}

            {advancedModified && (
              <button
                type="button"
                onClick={resetAdvanced}
                className="btn btn-ghost btn-sm gap-1.5"
              >
                <RotateCcw size={12} />
                Restablecer configuración
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Cliente y guardar ────────────────────────────────────────────── */}
      <div className="card p-5 space-y-3">
        <h2 className="font-semibold">Cliente / lead (opcional)</h2>
        <LeadCombobox
          value={selectedLead}
          onChange={(lead) => {
            setSelectedLead(lead);
            update({ leadId: lead?.id ?? "" });
          }}
        />

        {/* Tipo de cotización */}
        <div>
          <p className="mb-1.5 text-xs font-medium text-(--color-ink-soft)">
            Tipo de cotización
          </p>
          <div className="flex gap-2">
            {(
              [
                { key: "preliminary" as const, label: "Preventa" },
                { key: "final" as const, label: "Final (con invoice)" },
              ] as const
            ).map(({ key, label }) => (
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

        {/* Invoice fields — solo cuando kind === "final" */}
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

      {/* ── Modal vehículo scrapeado ─────────────────────────────────────── */}
      {showScrapedModal && scraping.data && (
        <ScrapedVehicleModal
          lot={extractLot(state.lotOrUrl)}
          data={scraping.data}
          sourceUrl={
            state.lotOrUrl.includes("://") ? state.lotOrUrl : undefined
          }
          onSave={(vehicle) => {
            update({ linkedVehicle: vehicle });
            setShowScrapedModal(false);
            scraping.reset();
          }}
          onClose={() => setShowScrapedModal(false)}
        />
      )}

      {/* ── Modal creación manual ────────────────────────────────────────── */}
      {showManualModal && (
        <ScrapedVehicleModal
          lot={extractLot(state.lotOrUrl)}
          sourceUrl={
            state.lotOrUrl.includes("://") ? state.lotOrUrl : undefined
          }
          onSave={(vehicle) => {
            update({ linkedVehicle: vehicle });
            setShowManualModal(false);
          }}
          onClose={() => setShowManualModal(false)}
        />
      )}

      {/* ── Modal precios de transporte ─────────────────────────────────── */}
      <TransportModal
        open={showTransportModal}
        onClose={() => setShowTransportModal(false)}
        isChile={isUsaChile}
        onSelect={(price) => update({ transport: price })}
      />

      {/* ── Modal ayuda FOB / MSRP ───────────────────────────────────────── */}
      <FobModal
        open={showFobModal}
        onClose={() => setShowFobModal(false)}
      />

      {/* ── Modal referencia de impuestos ────────────────────────────────── */}
      <TaxModal
        open={showTaxModal}
        onClose={() => setShowTaxModal(false)}
        onSelectGa={(v) => update({ ga_percent: v })}
        onSelectIva={(v) => update({ iva_percent: v })}
        onSelectIce={(v) => update({ ice_percent: v })}
      />

      {/* ── Modal editar vehículo vinculado ──────────────────────────────── */}
      {showEditModal && state.linkedVehicle && editDefaults && (
        <ScrapedVehicleModal
          lot={state.linkedVehicle.lot}
          vehicleId={state.linkedVehicle.id}
          editDefaults={editDefaults}
          onSave={(vehicle) => {
            setState((p) => ({
              ...p,
              linkedVehicle: vehicle,
              title: p.title === p.linkedVehicle?.name ? vehicle.name : p.title,
            }));
            setShowEditModal(false);
            setEditDefaults(null);
          }}
          onClose={() => {
            setShowEditModal(false);
            setEditDefaults(null);
          }}
        />
      )}
    </div>
  );
}
