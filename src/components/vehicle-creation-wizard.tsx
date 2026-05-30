"use client";

import { useState } from "react";
import {
  checkLotExists,
  scrapeCopartVehicle,
} from "@/app/(app)/vehiculos/actions";
import { parseCopartUrl, mergeData } from "@/components/vehicle-wizard/utils";
import { StepIndicator } from "@/components/vehicle-wizard/StepIndicator";
import { UrlStep } from "@/components/vehicle-wizard/UrlStep";
import { LoadingCard } from "@/components/vehicle-wizard/LoadingCard";
import { ScrapeErrorCard } from "@/components/vehicle-wizard/ScrapeErrorCard";
import { VehicleFormStep } from "@/components/vehicle-wizard/VehicleFormStep";
import type { WizardStep, LoadingPhase, ParsedUrl, CopartScrapedData } from "@/components/vehicle-wizard/types";

export function VehicleCreationWizard({
  action,
}: {
  action: (fd: FormData) => Promise<void>;
}) {
  const [step, setStep] = useState<WizardStep>("url");
  const [loadingPhase, setLoadingPhase] = useState<LoadingPhase>("checking");

  // URL step state (kept in orchestrator so it survives loading ↔ url transitions)
  const [urlInput, setUrlInput] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);

  // Data extracted across steps
  const [urlData, setUrlData] = useState<ParsedUrl | null>(null);
  const [normalizedUrl, setNormalizedUrl] = useState("");
  const [scraped, setScraped] = useState<CopartScrapedData | null>(null);

  // ── Step 1: process URL ─────────────────────────────────────────────────────

  async function handleUrlSubmit() {
    setUrlError(null);

    const parsed = parseCopartUrl(urlInput);
    if (!parsed.ok) {
      setUrlError(parsed.error);
      return;
    }

    setUrlData(parsed.data);
    setNormalizedUrl(parsed.normalizedUrl);
    setStep("loading");
    setLoadingPhase("checking");

    // Duplicate check — before any scraping cost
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

    // price, vin, color and transmission cannot come from the URL slug —
    // always call Decodo so step 2 arrives pre-filled.
    setLoadingPhase("scraping");
    console.log("Scraping Copart for URL:", parsed.normalizedUrl);
    const result = await scrapeCopartVehicle(parsed.normalizedUrl);
    console.log("Scraping result:", result);
    if (result.error || !result.data) {
      setStep("scrape-error");
      return;
    }

    setScraped(result.data);
    setStep("form");
  }

  // ── Retry scraping ──────────────────────────────────────────────────────────

  async function handleRetry() {
    if (!normalizedUrl) { setStep("url"); return; }
    setStep("loading");
    setLoadingPhase("scraping");
    const result = await scrapeCopartVehicle(normalizedUrl);
    if (result.error || !result.data) { setStep("scrape-error"); return; }
    setScraped(result.data);
    setStep("form");
  }

  // ── Try a different URL ─────────────────────────────────────────────────────

  function handleTryAnotherUrl() {
    setUrlData(null);
    setNormalizedUrl("");
    setScraped(null);
    setUrlError(null);
    setStep("url");
  }

  // ── Skip URL → go directly to form with empty defaults ─────────────────────

  function handleSkipUrl() {
    setUrlData(null);
    setScraped(null);
    setStep("form");
  }

  // ── Skip scraping → go directly to form ────────────────────────────────────

  function handleManualEntry() {
    setScraped(null);
    setStep("form");
  }

  // ── Back to step 1 from form ────────────────────────────────────────────────

  function handleBack() {
    handleTryAnotherUrl(); // same reset
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  const EMPTY_URL_DATA = { lot: "", name: "", year: "", location: "" };
  const merged = mergeData(urlData ?? EMPTY_URL_DATA, scraped);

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

      {step === "loading" && <LoadingCard phase={loadingPhase} />}

      {step === "scrape-error" && (
        <ScrapeErrorCard
          onRetry={handleRetry}
          onManualEntry={handleManualEntry}
          onTryAnotherUrl={handleTryAnotherUrl}
        />
      )}

      {step === "form" && (
        <VehicleFormStep
          merged={merged}
          action={action}
          onBack={handleBack}
        />
      )}
    </div>
  );
}
