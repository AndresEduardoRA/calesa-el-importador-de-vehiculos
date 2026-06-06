"use client";

import { useState, useMemo, useEffect } from "react";
import { ChevronLeft, ChevronRight, FileText } from "lucide-react";
import { computeQuote } from "@/lib/quote";
import type { AppSettings, LeadSafe, Vehicle } from "@/types/database";
import { useScrapingStore } from "@/lib/stores/scraping-store";
import { lookupVehicleByLot } from "@/app/(app)/cotizaciones/nuevo-flujo/actions";
import { saveQuote } from "@/app/(app)/cotizaciones/nuevo/actions";
import { initState, makeDefaults, toQuoteInputs, extractLot } from "./utils";
import type { WizardState } from "./types";
import { StepBar } from "./StepBar";
import { LinkBanner } from "./LinkBanner";
import { PreviewModal } from "./PreviewModal";
import { ScrapedVehicleModal } from "./ScrapedVehicleModal";
import { Step1Vehicle } from "./Step1Vehicle";
import { Step2Auction } from "./Step2Auction";
import { Step3Type } from "./Step3Type";
import { Step4CIF } from "./Step4CIF";
import { Step5Exchange } from "./Step5Exchange";
import { StepFinal } from "./StepFinal";

const TOTAL_STEPS = 5;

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
  const [step, setStep] = useState(1);
  const [state, setState] = useState<WizardState>(() => initState(settings));
  const [showPreview, setShowPreview] = useState(false);
  const [showScrapedModal, setShowScrapedModal] = useState(false);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const scraping = useScrapingStore();

  // Auto-advance to step 2 when scraping kicks off from step 1
  useEffect(() => {
    if (scraping.status === "loading" && step === 1) {
      setStep(2);
    }
  }, [scraping.status]); // eslint-disable-line react-hooks/exhaustive-deps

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
    if (res.error) { setLookupError(res.error); return; }
    if (res.vehicle) {
      update({ linkedVehicle: res.vehicle, lotOrUrl });
    } else if (lotOrUrl.includes("copart.com") || lotOrUrl.includes("/lot/")) {
      update({ lotOrUrl });
      scraping.startScraping(lotOrUrl);
      setLookupError("Vehículo no encontrado en BD. Importando desde Copart…");
    } else {
      setLookupError("Vehículo no encontrado. Ingresa la URL de Copart para importarlo.");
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

  const isFinal = step === TOTAL_STEPS + 1;

  return (
    <div className="space-y-4">
      {/* Scraping done banner */}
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
          <ChevronRight size={14} className="ml-auto shrink-0 text-(--color-copper)" />
        </button>
      )}

      {/* Step bar + persistent link input */}
      {!isFinal && (
        <>
          <StepBar
            current={step}
            onNavigate={setStep}
            onPreview={() => setShowPreview(true)}
          />
          {step > 1 && (
            <LinkBanner
              lotOrUrl={state.lotOrUrl}
              linkedVehicle={state.linkedVehicle}
              loading={lookupLoading}
              scrapingStatus={scraping.status}
              onChange={(v) => update({ lotOrUrl: v })}
              onSearch={handleLookup}
              onClear={() => update({ linkedVehicle: null })}
            />
          )}
        </>
      )}

      {/* Step content */}
      {isFinal ? (
        <StepFinal
          state={state}
          computed={computed}
          defaults={defaults}
          leads={leads}
          saving={saving}
          saveError={saveError}
          onUpdate={update}
          onSave={handleSave}
          onBack={() => setStep(TOTAL_STEPS)}
        />
      ) : (
        <>
          {step === 1 && (
            <Step1Vehicle
              state={state}
              lookupLoading={lookupLoading}
              lookupError={lookupError}
              scrapingStatus={scraping.status}
              onUpdate={update}
              onLookup={handleLookup}
            />
          )}
          {step === 2 && (
            <Step2Auction state={state} computed={computed} defaults={defaults} onUpdate={update} />
          )}
          {step === 3 && (
            <Step3Type state={state} computed={computed} defaults={defaults} onUpdate={update} />
          )}
          {step === 4 && (
            <Step4CIF state={state} computed={computed} defaults={defaults} onUpdate={update} />
          )}
          {step === 5 && (
            <Step5Exchange state={state} computed={computed} defaults={defaults} onUpdate={update} />
          )}

          {/* Navigation */}
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              disabled={step === 1}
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
              {step === TOTAL_STEPS ? "Revisar y guardar" : "Siguiente"}
              <ChevronRight size={15} />
            </button>
          </div>
        </>
      )}

      {/* Preview modal */}
      {showPreview && (
        <PreviewModal
          state={state}
          computed={computed}
          defaults={defaults}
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
