"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { FileClock, Eye, User2, Loader2, Save } from "lucide-react";
import { computeQuote } from "@/features/cotizaciones/usa/lib/quote";
import type { QuoteComputed } from "@/features/cotizaciones/usa/lib/quote";
import { QuoteExportCard } from "@/features/cotizaciones/usa/components/quote/client-quote-result-image";
import { buildQuoteExportData } from "@/features/cotizaciones/usa/components/quote/client-quote-export";
import { useLive } from "@/features/live/components/live-provider";
import { Modal } from "@/components/ui/modal";
import { cn, relativeTime } from "@/lib/utils";
import { getDeliveredQuoteForVehicle } from "@/features/cotizaciones/usa/actions";
import { initState, makeDefaults, toQuoteInputs } from "../../utils";
import { buildWizardPrefillFromParams } from "../../utils/prefill";
import type { VehicleType, WizardPrefill, WizardState } from "../../types";

import {
  reportQuote,
  invalidateQuote,
  reactivateQuote,
  deleteQuote,
} from "@/features/cotizaciones/actions";

import type { AppSettings, LeadSafe, Vehicle } from "@/types/database";

import type { WizardUpdate } from "../../../components/wizard-view-types";
import {
  useAdvancedConfig,
  useQuoteSave,
  useVehicleSearch,
} from "../../../hooks/use-quote-wizard";
import { VehicleSection } from "./vehicle-section";
import { QuoteTotalCard } from "./quote-total-card";
import { AdvancedConfigSection } from "../../../components/advanced-config-section";
import { QuoteModals } from "./quote-modals";
import { XCell } from "../../../components/x-cell";
import { DP_BY_YEAR, DP_BY_YEAR_MOTO } from "@/features/cotizaciones/const";

import { QuoteAccordionItem } from "@/features/cotizaciones/list/components/quote-accordion";
import type { QuoteWithLinks } from "@/features/cotizaciones/list/components/quote-list-item";

type SelectedLead = { id: string; name: string } | null;

function buildWizardPreview(
  state: WizardState,
  computed: QuoteComputed,
  asesor: string,
  exchangeMode: "official" | "blue" | "both",
  showBob: boolean,
) {
  return buildQuoteExportData({
    quoteId: "preview",
    date: new Date().toLocaleDateString("es-BO", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    }),
    exchangeMode,
    showBob,
    vehicleType: state.vehicleType ?? undefined,
    kind: state.kind,
    title: (state.title || state.linkedVehicle?.name)?.toUpperCase() ?? "‎",
    asesor,
    auction: state.auction,
    transfer_percent: state.transfer_percent,
    crane: state.crane,
    hybrid_export_cost: state.hybrid_export_cost,
    transport: state.transport,
    commission: state.commission,
    documentation: state.documentation,
    special_usa_account_enabled: state.special_usa_account_enabled,
    special_usa_account: state.special_usa_account,
    blue_dollar: state.blue_dollar,
    official_dollar: state.official_dollar,
    computed_fees: computed.computed_fees,
    computed_transfer_usa: computed.computed_transfer_usa,
    computed_policy: computed.computed_policy,
    computed_tax_ga: computed.computed_tax_ga,
    computed_tax_ice: computed.computed_tax_ice,
    computed_tax_iva: computed.computed_tax_iva,
    computed_total_usd_blue: computed.computed_total_usd_blue,
    computed_total_bob: computed.computed_total_bob,
    garantiaValue: computed.computed_participation_guarantee,
    showParticipationGuarantee: state.showParticipationGuarantee,
  });
}

export function QuoteWizard({
  settings,
  vehicles: _vehicles,
  leads: _leads,
  prefill,
  asesor = "—",
  currentUserId,
  currentUserRole,
  exchangeMode,
  showBob,
}: {
  settings: AppSettings;
  vehicles: Pick<Vehicle, "id" | "name" | "lot">[];
  leads: Pick<LeadSafe, "id" | "full_name">[];
  prefill?: WizardPrefill;
  asesor?: string;
  currentUserId?: string;
  currentUserRole?: string;
  exchangeMode: "official" | "blue" | "both";
  showBob: boolean;
}) {
  const defaults = useMemo(() => makeDefaults(settings), [settings]);
  const live = useLive();

  const [state, setState] = useState<WizardState>(() => ({
    ...initState(settings),
    ...prefill?.state,
  }));

  const update = useCallback<WizardUpdate>(
    (updates) => setState((prev) => ({ ...prev, ...updates })),
    [],
  );

  const [selectedLead, setSelectedLead] = useState<SelectedLead>(
    prefill?.lead ?? null,
  );
  const handleLeadChange = useCallback(
    (lead: SelectedLead) => {
      setSelectedLead(lead);
      update({ leadId: lead?.id ?? "" });
    },
    [update],
  );

  const computed = useMemo(() => computeQuote(toQuoteInputs(state)), [state]);

  // ── Flags derivados ────────────────────────────────────────────────────
  const showDoc =
    state.vehicleType === "auto" || state.vehicleType === "hybrid";
  const showHybrid = state.vehicleType === "hybrid";
  const showPolicy = state.vehicleType !== "usa_chile";
  const isUsaChile = state.vehicleType === "usa_chile";

  // ── Hooks de funcionalidad ──────────────────────────────────────────────
  const vehicle = useVehicleSearch({ state, update });
  const { saving, saveError, handleSave } = useQuoteSave(state, {
    exchangeMode,
    showBob,
  });
  const { advancedModified, resetAdvanced } = useAdvancedConfig({
    state,
    defaults,
    update,
    showPolicy,
  });

  // ── Visibilidad de modales de ayuda ─────────────────────────────────────
  const [logoBase64, setLogoBase64] = useState<string | null>(null);
  useEffect(() => {
    fetch("/img/logo-text.png")
      .then((r) => r.blob())
      .then((blob) => {
        const reader = new FileReader();
        reader.onloadend = () => setLogoBase64(reader.result as string);
        reader.readAsDataURL(blob);
      });
  }, []);

  const [showTransportModal, setShowTransportModal] = useState(false);
  const [showFobModal, setShowFobModal] = useState(false);
  const [showTaxModal, setShowTaxModal] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  // ── Cotización entregada previa del vehículo vinculado ──────────────────
  const linkedVehicleId = state.linkedVehicle?.id;
  const [deliveredQuote, setDeliveredQuote] = useState<QuoteWithLinks | null>(
    null,
  );
  const [showPrevPreview, setShowPrevPreview] = useState(false);
  useEffect(() => {
    let active = true;
    (async () => {
      const q = linkedVehicleId
        ? await getDeliveredQuoteForVehicle(linkedVehicleId)
        : null;
      if (active) setDeliveredQuote(q);
    })();
    return () => {
      active = false;
    };
  }, [linkedVehicleId]);
  const deliveredAuthor =
    deliveredQuote?.creator?.full_name ??
    deliveredQuote?.creator?.handle ??
    "—";

  // "Cotizar de nuevo" desde el aviso: autorrellena las celdas en su lugar
  // (sin navegar) y cierra el modal de previsualización.
  const handleRequote = useCallback(
    (params: URLSearchParams) => {
      const pf = buildWizardPrefillFromParams(
        Object.fromEntries(params.entries()),
      );
      if (pf?.state) setState((prev) => ({ ...prev, ...pf.state }));
      if (pf?.lead) handleLeadChange({ id: pf.lead.id, name: pf.lead.name });
      setShowPrevPreview(false);
    },
    [handleLeadChange],
  );

  const sectionProps = { state, update, defaults, computed };

    const dpTable = state.vehicleType === "moto" ? DP_BY_YEAR_MOTO : DP_BY_YEAR;
  
    // const showOfficial = exchangeMode === "official" || exchangeMode === "both";
    // const showBlue = exchangeMode === "blue" || exchangeMode === "both";
    // const bothVisible = showOfficial && showBlue;
    const bothVisible = true;

const fees = computed.computed_fees;
  const transfer = computed.computed_transfer_usa;

  function selectVehicleType(key: VehicleType) {
    const nextHasDoc = key === "auto" || key === "hybrid";
    const nextHasHybrid = key === "hybrid";
    const nextIsMoto = key === "moto";
    const prevIsMoto = state.vehicleType === "moto";

    let nextDpFactor = state.gasoline_dp_factor;
    if (nextIsMoto !== prevIsMoto) {
      const srcTable = prevIsMoto ? DP_BY_YEAR_MOTO : DP_BY_YEAR;
      const dstTable = nextIsMoto ? DP_BY_YEAR_MOTO : DP_BY_YEAR;
      const matched = srcTable.find(
        (e) => e.factor === state.gasoline_dp_factor,
      );
      const year = matched?.year;
      nextDpFactor =
        (year ? dstTable.find((e) => e.year === year)?.factor : undefined) ??
        dstTable[0].factor;
    }

    update({
      vehicleType: key,
      gasoline_dp_factor: nextDpFactor,
      documentation: nextHasDoc ? defaults.documentation : 0,
      hybrid_export_cost: nextHasHybrid ? defaults.hybrid_export_cost : 0,
    });
  }

const VEHICLE_TYPES: { key: VehicleType; label: string }[] = [
  { key: "moto", label: "Moto" },
  { key: "auto", label: "Auto Gasolina" },
  { key: "usa_chile", label: "USA → Chile" },
  { key: "hybrid", label: "Híbrido / Eléctrico" },
];

// IVA e ICE comparten la misma base (CIF + GA).
  const taxBaseAfterGa = computed.computed_cif + computed.computed_tax_ga;

  return (
    <div className="space-y-4">
      {/* ── Aviso: el vehículo ya tiene una cotización entregada ─────────── */}
      {deliveredQuote && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-300/70 bg-amber-50 px-4 py-3 text-sm dark:border-amber-700/50 dark:bg-amber-900/20">
          <FileClock
            size={18}
            className="shrink-0 text-amber-600 dark:text-amber-400"
          />
          <div className="min-w-0 flex-1">
            <p className="font-medium text-amber-800 dark:text-amber-200">
              Este vehículo ya tiene una cotización entregada.
            </p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-amber-700 dark:text-amber-300/90">
              <User2 size={12} className="shrink-0" />
              <span>Por {deliveredAuthor}</span>
              <span>·</span>
              <span>{relativeTime(deliveredQuote.created_at)}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowPrevPreview(true)}
            className="btn btn-secondary btn-sm shrink-0"
          >
            <Eye size={14} />
            Previsualizar
          </button>
        </div>
      )}

      {/* ── Formulario principal ─────────────────────────────────────────── */}
      <div className="card p-5">
        <VehicleSection
          state={state}
          update={update}
          selectedLead={selectedLead}
          onLeadChange={handleLeadChange}
          title={state.title}
          linkedVehicle={state.linkedVehicle}
          vehicleIncomplete={state.linkedVehicle?.vehicleIncomplete}
          searchResults={vehicle.searchResults}
          isSearching={vehicle.isSearching}
          pendingAuctionUrl={vehicle.pendingAuctionUrl}
          scrapingDone={vehicle.scrapingDone}
          scrapingStatus={vehicle.scrapingStatus}
          scrapingError={vehicle.scrapingError}
          scrapingPartial={vehicle.scrapingPartial}
          onTitleChange={vehicle.handleTitleChange}
          onSelectVehicle={vehicle.handleSelectVehicle}
          onStartScraping={vehicle.handleStartScraping}
          onStartScrapingLot={vehicle.handleStartScrapingLot}
          onRetryAll={vehicle.handleRetryAll}
          onRetryInfo={vehicle.handleRetryInfo}
          onRetryImages={vehicle.handleRetryImages}
          onOpenManual={vehicle.handleOpenManual}
          onUnlinkVehicle={vehicle.handleUnlinkVehicle}
          onEditVehicle={vehicle.handleEditVehicle}
          onShowScrapedModal={vehicle.openScrapedModal}
          onSaveTitleOnly={vehicle.handleSaveTitleOnly}
          onShowPreview={() => setShowPreview(true)}
        />

        <div className="grid gap-6 md:grid-cols-2 mt-4">
          <div className="flex flex-col justify-between gap-6">
                <div className="space-y-3">
                  {/* Tipos de cambio */}
                  <div
                    className={`grid gap-3 ${bothVisible ? "grid-cols-2" : "grid-cols-1"}`}
                  >
                    <XCell
                      label={live ? "Dólar oficial" : "Dólar oficial (Bs)"}
                      value={state.official_dollar}
                      onChange={(v) => update({ official_dollar: v })}
                      defaultValue={defaults.official_dollar}
                      format="raw"
                      inputStep={0.01}
                      color="yellow"
                    />
                    <XCell
                      label={live ? "Dólar paralelo" : "Dólar paralelo (Bs)"}
                      value={state.blue_dollar}
                      onChange={(v) => update({ blue_dollar: v })}
                      defaultValue={defaults.blue_dollar}
                      format="raw"
                      inputStep={0.01}
                      color="yellow"
                    />
                  </div>
          
                  {/* FOB / MSRP */}
                  {!isUsaChile && (
                    <XCell
                      label={live ? "PRECIO BASE" : "VALOR TABLA (FOB o MSRP)"}
                      value={state.fob_or_msrp}
                      onChange={(v) => update({ fob_or_msrp: v })}
                      color="yellow"
                      onHelp={() => setShowFobModal(true)}
                    />
                  )}
          
                  {/* Factor DP — en live va dentro de una sección avanzada colapsada */}
                  {!isUsaChile &&
                    (() => {
                      const dpBlock = (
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
                            {dpTable.map(({ year, factor }) => (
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
                      );
                      return live ? (
                        <details className="rounded-md border border-(--color-line) px-3 py-2">
                          <summary className="cursor-pointer select-none text-xs font-medium text-(--color-ink-soft)">
                            Configuración avanzada
                          </summary>
                          <div className="mt-3">{dpBlock}</div>
                        </details>
                      ) : (
                        dpBlock
                      );
                    })()}
                </div>
          
                {/* Toggle show/hide garantía */}
                <div className="space-y-3">
                  <label className="flex cursor-pointer items-center gap-2 select-none">
                    <div className="relative">
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={state.showParticipationGuarantee}
                        onChange={(e) =>
                          update({ showParticipationGuarantee: e.target.checked })
                        }
                      />
                      <div
                        className={`h-5 w-9 rounded-full transition-colors ${
                          state.showParticipationGuarantee
                            ? "bg-(--color-copper)"
                            : "bg-(--color-line)"
                        }`}
                      />
                      <div
                        className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                          state.showParticipationGuarantee
                            ? "translate-x-4"
                            : "translate-x-0"
                        }`}
                      />
                    </div>
                    <span className="text-xs text-(--color-ink-soft)">
                      Mostrar garantía de participación
                    </span>
                  </label>
          
                  <div
                    className={
                      state.showParticipationGuarantee
                        ? undefined
                        : "opacity-40 pointer-events-none"
                    }
                  >
                    <XCell
                      label="Garantía de participación"
                      value={computed.computed_participation_guarantee}
                      onChange={(v) =>
                        update({
                          participation_guarantee_percent:
                            state.auction > 0
                              ? v / state.auction
                              : state.participation_guarantee_percent,
                        })
                      }
                      defaultValue={
                        state.auction * defaults.participation_guarantee_percent
                      }
                      formulaValue={state.participation_guarantee_percent}
                      onFormulaChange={(v) =>
                        update({ participation_guarantee_percent: v })
                      }
                      formulaDefaultValue={defaults.participation_guarantee_percent}
                      formulaHint={`Editar % · ahora: ${(state.participation_guarantee_percent * 100).toFixed(2)}% de la subasta`}
                      formulaFormat="pct"
                      color="yellow"
                      onRevert={() =>
                        update({
                          participation_guarantee_percent:
                            defaults.participation_guarantee_percent,
                        })
                      }
                      onRevertFormula={() =>
                        update({
                          participation_guarantee_percent:
                            defaults.participation_guarantee_percent,
                        })
                      }
                    />
                  </div>
                </div>
          
                {/* Total — visible aquí solo en desktop */}
                <div className="hidden md:block">
                  <QuoteTotalCard
                    computed={computed}
                    warranty={state.showParticipationGuarantee}
                    participationGuaranteePercent={state.participation_guarantee_percent}
                    exchangeMode={exchangeMode}
                    showBob={showBob}
                  />
                </div>
              </div>

          {/* <CostsColumn
            {...sectionProps}
            showDoc={showDoc}
            showHybrid={showHybrid}
            showPolicy={showPolicy}
          /> */}
          <div className="space-y-3">
                {/* Subasta */}
                <XCell
                  label="Remate Aproximado"
                  value={state.auction}
                  onChange={(v) => update({ auction: v })}
                  color="yellow"
                />
          
                {/* Cuenta especial USA (opcional) — se suma a costos USA (blue) cuando está activa */}
                <div className="space-y-2">
                  <label className="flex cursor-pointer items-center gap-2 select-none">
                    <div className="relative">
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={state.special_usa_account_enabled}
                        onChange={(e) =>
                          update({ special_usa_account_enabled: e.target.checked })
                        }
                      />
                      <div
                        className={`h-5 w-9 rounded-full transition-colors ${
                          state.special_usa_account_enabled
                            ? "bg-(--color-copper)"
                            : "bg-(--color-line)"
                        }`}
                      />
                      <div
                        className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                          state.special_usa_account_enabled
                            ? "translate-x-4"
                            : "translate-x-0"
                        }`}
                      />
                    </div>
                    <span className="text-xs text-(--color-ink-soft)">
                      Cuenta especial USA
                    </span>
                  </label>
                  {state.special_usa_account_enabled && (
                    <XCell
                      label="Cuenta especial USA"
                      value={state.special_usa_account}
                      onChange={(v) => update({ special_usa_account: v })}
                      defaultValue={defaults.special_usa_account}
                      color="yellow"
                    />
                  )}
                </div>
          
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
                  formulaDefaultValue={defaults.fees_percent}
                  formulaHint={`Editar % · ahora: ${(state.fees_percent * 100).toFixed(2)}% de la subasta`}
                  formulaFormat="pct"
                  color="yellow"
                  onRevert={() => update({ fees_percent: defaults.fees_percent })}
                  onRevertFormula={() => update({ fees_percent: defaults.fees_percent })}
                />
          
                {/* Transferencia */}
                <XCell
                  label="Transferencia a USA"
                  value={transfer}
                  onChange={(v) => {
                    const base = state.auction + fees;
                    update({
                      transfer_percent: base > 0 ? v / base : state.transfer_percent,
                    });
                  }}
                  defaultValue={(state.auction + fees) * defaults.transfer_percent}
                  formulaValue={state.transfer_percent}
                  onFormulaChange={(v) => update({ transfer_percent: v })}
                  formulaDefaultValue={defaults.transfer_percent}
                  formulaHint={`Editar % · ahora: ${(state.transfer_percent * 100).toFixed(2)}% de (subasta + fees)`}
                  formulaFormat="pct"
                  color="yellow"
                  onRevert={() => update({ transfer_percent: defaults.transfer_percent })}
                  onRevertFormula={() =>
                    update({ transfer_percent: defaults.transfer_percent })
                  }
                />
          
                {/* Tipo de vehículo */}
                <div>
                  {/* <p className="mb-1.5 text-xs font-medium text-(--color-ink-soft)">
                    Tipo de vehículo
                  </p> */}
                  <div className="flex flex-wrap gap-2">
                    {VEHICLE_TYPES.map(({ key, label }) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => selectVehicleType(key)}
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
                      label="Costo Export. Híbrido / Eléctrico"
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
                        (1 + state.ga_percent) * (state.ice_percent + state.iva_percent);
                      if (T <= 0 || state.gasoline_dp_factor <= 0) return;
                      const targetCif = (newTotal - computed.computed_policy) / T;
                      const cifFixed =
                        state.flete + state.gto_pto + state.gto_garage + state.utility;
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

        <div className="mt-6">
      {/* <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
        Impuestos bolivianos
      </p> */}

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
          onFormulaChange={(v) =>
            update({
              iva_percent:
                taxBaseAfterGa > 0 ? v / taxBaseAfterGa : state.iva_percent,
            })
          }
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
          onFormulaChange={(v) =>
            update({
              ice_percent:
                taxBaseAfterGa > 0 ? v / taxBaseAfterGa : state.ice_percent,
            })
          }
          formulaFormat="usd"
          formulaHint="Editar monto ICE en USD (recalcula el %)"
          onHelp={() => setShowTaxModal(true)}
        />
      </div>
    </div>

        {/* Total — al final, solo en mobile */}
        <div className="mt-6 md:hidden">
          <QuoteTotalCard
            computed={computed}
            warranty={state.showParticipationGuarantee}
            participationGuaranteePercent={state.participation_guarantee_percent}
            exchangeMode={exchangeMode}
            showBob={showBob}
          />
        </div>
      </div>

      {/* ── Configuración avanzada ───────────────────────────────────────── */}
      <AdvancedConfigSection
        {...sectionProps}
        showPolicy={showPolicy}
        advancedModified={advancedModified}
        onReset={resetAdvanced}
      />

<>
      <button
        type="button"
        onClick={handleSave}
        disabled={saving}
        className="btn btn-copper w-full gap-1.5 py-3"
      >
        {saving ? (
          <Loader2 size={15} className="animate-spin" />
        ) : (
          <Save size={15} />
        )}
        Guardar cotización
      </button>
      {saveError && <p className="text-sm text-(--color-rust)">{saveError}</p>}
    </>
      {/* ── Modales ──────────────────────────────────────────────────────── */}
      <QuoteModals
        state={state}
        update={update}
        vehicle={vehicle}
        transport={{
          open: showTransportModal,
          onClose: () => setShowTransportModal(false),
          isChile: isUsaChile,
        }}
        fob={{ open: showFobModal, onClose: () => setShowFobModal(false) }}
        tax={{ open: showTaxModal, onClose: () => setShowTaxModal(false) }}
      />

      {/* ── Preview de la cotización exportable ──────────────────────────── */}
      <Modal
        open={showPreview}
        onClose={() => setShowPreview(false)}
        title="Vista previa de la cotización"
      >
        <QuoteExportCard
          data={{
            ...buildWizardPreview(state, computed, asesor, exchangeMode, showBob),
            logoUrl: logoBase64,
            hideCurrency: live,
          }}
        />
      </Modal>

      {/* ── Cotización entregada previa (mismas acciones, sin Compartir) ─── */}
      <Modal
        open={showPrevPreview}
        onClose={() => setShowPrevPreview(false)}
        title="Última cotización entregada"
      >
        {deliveredQuote && (
          <QuoteAccordionItem
            quote={deliveredQuote}
            currentUserId={currentUserId}
            currentUserRole={currentUserRole}
            onReport={reportQuote}
            onInvalidate={invalidateQuote}
            onReactivate={reactivateQuote}
            onDelete={deleteQuote}
            hideShare
            onRequote={handleRequote}
            exchangeMode={exchangeMode}
          />
        )}
      </Modal>
    </div>
  );
}
