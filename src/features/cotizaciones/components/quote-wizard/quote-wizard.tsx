"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { FileClock, Eye, User2 } from "lucide-react";
import { computeQuote } from "@/lib/quote";
import type { QuoteComputed } from "@/lib/quote";
import { QuoteExportCard } from "@/features/share/components/quote-export-card";
import { buildQuoteExportData } from "@/lib/quote-export";
import { useLive } from "@/features/live/components/live-provider";
import { Modal } from "@/components/ui/modal";
import { relativeTime } from "@/lib/utils";
import { QuoteAccordionItem } from "@/features/cotizaciones/components/quote-accordion";
import type { QuoteWithLinks } from "@/features/cotizaciones/components/quote-list-item";
import { getDeliveredQuoteForVehicle } from "@/features/cotizaciones/actions/actions-copart";
import {
  reportQuote,
  invalidateQuote,
  reactivateQuote,
  deleteQuote,
} from "@/features/cotizaciones/actions/actions-view";
import type { AppSettings, LeadSafe, Vehicle } from "@/types/database";
import { initState, makeDefaults, toQuoteInputs } from "./utils";
import { buildWizardPrefillFromParams } from "./prefill";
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
import { XCell } from "./XCell";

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
            exchangeMode={exchangeMode}
            showBob={showBob}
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
