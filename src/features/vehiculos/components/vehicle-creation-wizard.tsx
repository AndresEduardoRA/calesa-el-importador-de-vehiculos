"use client";

import { useState } from "react";
import { useScrapingStore } from "@/lib/stores/scraping-store";
import { parseAuctionUrl, mergeData } from "@/features/vehiculos/components/vehicle-wizard/utils";
import { StepIndicator } from "@/features/vehiculos/components/vehicle-wizard/StepIndicator";
import { UrlStep } from "@/features/vehiculos/components/vehicle-wizard/UrlStep";
import { LoadingCard } from "@/features/vehiculos/components/vehicle-wizard/LoadingCard";
import { VehicleFormStep } from "@/features/vehiculos/components/vehicle-wizard/VehicleFormStep";
import type { WizardStep, ParsedUrl } from "@/features/vehiculos/components/vehicle-wizard/types";
import { checkLotExists } from "@/features/vehiculos/actions/actions-copart";

export function VehicleCreationWizard({
  action,
}: {
  action: (fd: FormData) => Promise<void>;
}) {
  const [step, setStep] = useState<WizardStep>("url");

  const [urlInput, setUrlInput] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);
  const [urlData, setUrlData] = useState<ParsedUrl | null>(null);

  const { status: scrapingStatus, data: scrapedData, startScraping, reset: resetScraping } =
    useScrapingStore();

  // ── Step 1: process URL ─────────────────────────────────────────────────────

  async function handleUrlSubmit() {
    setUrlError(null);

    const parsed = parseAuctionUrl(urlInput);
    if (!parsed.ok) {
      setUrlError(parsed.error);
      return;
    }

    setStep("loading");

    const dup = await checkLotExists(parsed.data.lot);

    if (dup.error) {
      setUrlError(dup.error);
      setStep("url");
      return;
    }
    if (dup.exists) {
      setUrlError(
        `Ya existe un vehículo con el lote ${parsed.data.lot}. Verifica el número de lote.`,
      );
      setStep("url");
      return;
    }

    setUrlData(parsed.data);
    setStep("form");
    // Scraping in background — does not block the form
    startScraping(parsed.normalizedUrl);
  }

  // ── Back to step 1 from form ────────────────────────────────────────────────

  function handleBack() {
    setUrlData(null);
    setUrlError(null);
    resetScraping();
    setStep("url");
  }

  // ── Skip URL → go directly to form with empty defaults ─────────────────────

  function handleSkipUrl() {
    setUrlData(null);
    resetScraping();
    setStep("form");
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  const EMPTY_URL_DATA = { lot: "", name: "", year: "", location: "", source_url: "" };
  const merged = mergeData(urlData ?? EMPTY_URL_DATA, scrapedData);

  return (
    <div className="space-y-6">
      <StepIndicator step={step} />

      {step === "url" && (
        <UrlStep
          urlInput={urlInput}
          urlError={urlError}
          onChange={(v) => { setUrlInput(v); setUrlError(null); }}
          onSubmit={handleUrlSubmit}
          onSkip={handleSkipUrl}
        />
      )}

      {step === "loading" && <LoadingCard />}

      {step === "form" && (
        <VehicleFormStep
          key={scrapedData ? "scraped" : "url-only"}
          merged={merged}
          action={action}
          onBack={handleBack}
          scrapingStatus={scrapingStatus}
        />
      )}
    </div>
  );
}
