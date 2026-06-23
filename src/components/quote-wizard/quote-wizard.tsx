"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { computeQuote } from "@/lib/quote";
import type { QuoteComputed } from "@/lib/quote";
import { QuoteExportCard } from "@/components/quote-export-card";
import { buildQuoteExportData } from "@/lib/quote-export";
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

function buildWizardPreview(
  state: WizardState,
  computed: QuoteComputed,
  asesor: string,
) {
  return buildQuoteExportData({
    quoteId: "preview",
    date: new Date().toLocaleDateString("es-BO", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    }),
    vehicleType: state.vehicleType ?? undefined,
    kind: state.kind,
    title:
      (state.title || state.linkedVehicle?.name)?.toUpperCase() ??
      "‎",
    asesor,
    auction: state.auction,
    transfer_percent: state.transfer_percent,
    crane: state.crane,
    hybrid_export_cost: state.hybrid_export_cost,
    transport: state.transport,
    commission: state.commission,
    documentation: state.documentation,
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
  });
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
        <QuoteExportCard
          data={{ ...buildWizardPreview(state, computed, asesor), logoUrl: logoBase64 }}
        />
      </Modal>
    </div>
  );
}
