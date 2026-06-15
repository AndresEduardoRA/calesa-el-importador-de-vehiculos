"use client";

import { useCallback, useMemo, useState } from "react";
import { computeQuote } from "@/lib/quote";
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
          onTitleChange={vehicle.handleTitleChange}
          onSelectVehicle={vehicle.handleSelectVehicle}
          onStartScraping={vehicle.handleStartScraping}
          onOpenManual={vehicle.handleOpenManual}
          onUnlinkVehicle={vehicle.handleUnlinkVehicle}
          onEditVehicle={vehicle.handleEditVehicle}
          onShowScrapedModal={vehicle.openScrapedModal}
          onSaveTitleOnly={vehicle.handleSaveTitleOnly}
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
    </div>
  );
}
