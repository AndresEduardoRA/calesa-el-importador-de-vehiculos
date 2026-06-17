"use client";

import { useCallback, useMemo, useState } from "react";
import { computeQuote } from "@/lib/quote";
import type { QuoteComputed } from "@/lib/quote";
import { QuoteExportCard } from "@/components/quote-export-card";
import type {
  QuoteExportData,
  QuoteGroup,
  QuoteLineItem,
} from "@/components/quote-export-card";
import { Modal } from "@/components/modal";
import type { AppSettings, LeadSafe, Vehicle } from "@/types/database";
import { initState, makeDefaults, toQuoteInputs } from "./utils";
import type { WizardPrefill, WizardState } from "./types";
import type { WizardUpdate } from "./wizard-view-types";
import {
  useAdvancedConfig,
  useQuoteSave,
  useVehicleSearch,
} from "./useQuoteWizard";
import { VehicleSection } from "./VehicleSection";
import { ReferenceColumn } from "./ReferenceColumn";
import { CostsColumn } from "./CostsColumn";
import { TaxesSection } from "./TaxesSection";
import { QuoteTotalCard } from "./QuoteTotalCard";
import { AdvancedConfigSection } from "./AdvancedConfigSection";
import { ClientSaveSection } from "./ClientSaveSection";
import { QuoteModals } from "./QuoteModals";

type SelectedLead = { id: string; name: string } | null;

const CATEGORIES: Record<string, string> = {
  auto: "COTIZACIÓN AUTOS",
  moto: "COTIZACIÓN MOTOS",
  hybrid: "COTIZACIÓN HÍBRIDOS Y ELÉCTRICOS",
  usa_chile: "COTIZACIÓN USA - CHILE",
};

function buildWizardPreview(
  state: WizardState,
  computed: QuoteComputed,
  asesor: string,
): QuoteExportData {
  const showPolicy = state.vehicleType !== "usa_chile";
  const showDoc =
    state.vehicleType === "auto" || state.vehicleType === "hybrid";
  const showHybrid = state.vehicleType === "hybrid";
  const isFinal = state.kind === "final";

  const g1: QuoteLineItem[] = [
    {
      label: isFinal ? "Precio" : "Remate",
      value: state.auction,
      description: isFinal
        ? "Costo adquirido en subasta Copart"
        : "Probabilidad de compra en subasta",
    },
    ...(computed.computed_fees > 0
      ? [
          {
            label: "Fees / Tarifa USA",
            value: computed.computed_fees,
            description: "Impuesto de Subasta USA",
          },
        ]
      : []),
    ...(computed.computed_transfer_usa > 0
      ? [
          {
            label: "Transferencia a USA",
            value: computed.computed_transfer_usa,
            description: `Comisión ${(state.transfer_percent * 100).toFixed(1)}% (transferencia a USA)`,
          },
        ]
      : []),
  ];

  const g2: QuoteLineItem[] = [
    ...(state.crane > 0
      ? [
          {
            label: "Grúa",
            value: state.crane,
            description: "Traslado al puerto (USA)",
          },
        ]
      : []),
    ...(showHybrid && state.hybrid_export_cost > 0
      ? [
          {
            label: "Costo Export. Híbrido/Elect.",
            value: state.hybrid_export_cost,
            description: "Trámite en USA",
          },
        ]
      : []),
    ...(state.transport > 0
      ? [
          {
            label: "Transporte",
            value: state.transport,
            description:
              state.vehicleType === "usa_chile"
                ? "USA - Chile"
                : "USA - Chile / Chile - Bolivia (Cbba)",
          },
        ]
      : []),
    ...(state.commission > 0
      ? [
          {
            label: "Comisión",
            value: state.commission,
            description: "Servicio de logística",
          },
        ]
      : []),
    ...(showDoc && state.documentation > 0
      ? [
          {
            label: "Documentación de ingreso",
            value: state.documentation,
            description: "Facturas y documentos de ingreso",
          },
        ]
      : []),
  ];

  const g3: QuoteLineItem[] = [
    ...(showPolicy && computed.computed_policy > 0
      ? [
          {
            label: "Póliza",
            value:
              computed.computed_policy +
              computed.computed_tax_ga +
              computed.computed_tax_ice +
              computed.computed_tax_iva,
            description: "Costo de la Póliza (Nacionalización)",
            valueAccent: "orange" as const,
          },
        ]
      : []),
  ];

  const groups: QuoteGroup[] = [
    ...(g1.length > 0
      ? [
          {
            items: g1,
            tipoCambio: "Paralelo",
            rate: state.blue_dollar,
            plazo: "2 días",
            accent: "parallel" as const,
            defaultValueAccent: "yellow" as const,
            exchangeColor: "yellow" as const,
            plazoColor: "yellow" as const,
          },
        ]
      : []),
    ...(g2.length > 0
      ? [
          {
            items: g2,
            tipoCambio: "Paralelo",
            rate: state.blue_dollar,
            plazo: "7 días",
            accent: "parallel" as const,
            defaultValueAccent: "green" as const,
            exchangeColor: "green" as const,
            plazoColor: "green" as const,
          },
        ]
      : []),
    ...(g3.length > 0
      ? [
          {
            items: g3,
            tipoCambio: "Oficial",
            rate: state.official_dollar,
            plazo: "3½ a 4 meses",
            accent: "official" as const,
            defaultValueAccent: "green" as const,
          },
        ]
      : []),
  ];

  return {
    quoteId: "preview",
    date: new Date().toLocaleDateString("es-BO", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    }),
    category: state.vehicleType
      ? (CATEGORIES[state.vehicleType] ?? "COTIZACIÓN")
      : "COTIZACIÓN",
    title:
      (state.title || state.linkedVehicle?.name)?.toUpperCase() ??
      "COTIZACIÓN PERSONALIZADA",
    asesor,
    groups,
    totalUsd: computed.computed_total_usd_blue,
    totalBob: computed.computed_total_bob,
    totalNote:
      state.vehicleType === "usa_chile"
        ? "No incluye reparación"
        : "Todo con papeles, fuera de Aduana Nacional (No incluye reparación)",
    disclaimer:
      "Nota: Cotización referencial. Los valores finales dependen del resultado de la subasta y el tipo de cambio del día.",
    garantiaLabel: "15% GARANTÍA PARA PARTICIPACIÓN:",
    garantiaValue: Math.round(state.auction * 0.15),
  };
}

export function QuoteWizard({
  settings,
  vehicles: _vehicles,
  leads: _leads,
  prefill,
  asesor = "—",
}: {
  settings: AppSettings;
  vehicles: Pick<Vehicle, "id" | "name" | "lot">[];
  leads: Pick<LeadSafe, "id" | "full_name">[];
  prefill?: WizardPrefill;
  asesor?: string;
}) {
  const defaults = useMemo(() => makeDefaults(settings), [settings]);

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
  const { saving, saveError, handleSave } = useQuoteSave(state);
  const { advancedModified, resetAdvanced } = useAdvancedConfig({
    state,
    defaults,
    update,
    showPolicy,
  });

  // ── Visibilidad de modales de ayuda ─────────────────────────────────────
  const [showTransportModal, setShowTransportModal] = useState(false);
  const [showFobModal, setShowFobModal] = useState(false);
  const [showTaxModal, setShowTaxModal] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const sectionProps = { state, update, defaults, computed };

  return (
    <div className="space-y-4">
      {/* ── Formulario principal ─────────────────────────────────────────── */}
      <div className="card p-5">
        <VehicleSection
          state={state}
          update={update}
          selectedLead={selectedLead}
          onLeadChange={handleLeadChange}
          // ---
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
          <ReferenceColumn
            {...sectionProps}
            isUsaChile={isUsaChile}
            onShowFob={() => setShowFobModal(true)}
          />
          <CostsColumn
            {...sectionProps}
            showDoc={showDoc}
            showHybrid={showHybrid}
            showPolicy={showPolicy}
            onShowTransport={() => setShowTransportModal(true)}
          />
        </div>

        <TaxesSection
          {...sectionProps}
          onShowTax={() => setShowTaxModal(true)}
        />

        {/* Total — al final, solo en mobile */}
        <div className="mt-6 md:hidden">
          <QuoteTotalCard computed={computed} />
        </div>
      </div>

      {/* ── Configuración avanzada ───────────────────────────────────────── */}
      <AdvancedConfigSection
        {...sectionProps}
        showPolicy={showPolicy}
        advancedModified={advancedModified}
        onReset={resetAdvanced}
      />

      {/* ── Cliente y guardar ────────────────────────────────────────────── */}
      <ClientSaveSection
        saving={saving}
        saveError={saveError}
        onSave={handleSave}
      />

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
        <QuoteExportCard data={buildWizardPreview(state, computed, asesor)} />
      </Modal>
    </div>
  );
}
