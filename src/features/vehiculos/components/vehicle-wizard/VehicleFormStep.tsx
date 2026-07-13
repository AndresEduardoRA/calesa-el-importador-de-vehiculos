"use client";

import { useRef, useState } from "react";
import { Loader2, Save, ArrowLeft, CheckCircle, AlertCircle } from "lucide-react";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { VehicleFormCards } from "@/features/vehiculos/components/subs/vehicle-form-cards";
import { validateVehicleForm } from "./utils";
import type { VehicleValues } from "./types";
import type { ScrapingStatus } from "@/lib/stores/scraping-store";

function ScrapingBanner({ status }: { status: ScrapingStatus }) {
  if (status === "idle") return null;
  if (status === "loading")
    return (
      <div className="flex items-center gap-2 rounded border border-(--color-line) bg-(--color-surface-2) px-3 py-2 text-sm text-(--color-text-muted)">
        <Loader2 size={14} className="animate-spin" />
        Cargando datos de Copart…
      </div>
    );
  if (status === "done")
    return (
      <div className="flex items-center gap-2 rounded border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-700 dark:border-green-700 dark:bg-green-950/30 dark:text-green-400">
        <CheckCircle size={14} />
        Datos de Copart aplicados correctamente.
      </div>
    );
  return (
    <div className="flex items-center gap-2 rounded border border-(--color-rust) bg-(--color-rust-soft) px-3 py-2 text-sm text-(--color-rust)">
      <AlertCircle size={14} />
      No se pudieron cargar datos de Copart. Puedes completar el formulario manualmente.
    </div>
  );
}

export function VehicleFormStep({
  merged,
  action,
  onBack,
  scrapingStatus = "idle",
}: {
  merged: VehicleValues;
  action: (fd: FormData) => Promise<void>;
  onBack: () => void;
  scrapingStatus?: ScrapingStatus;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);

  function clearFieldError(key: string) {
    setFieldErrors((prev) => {
      const { [key]: _, ...rest } = prev;
      return rest;
    });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!formRef.current) return;

    const fd = new FormData(formRef.current);
    const errors = validateVehicleForm(fd);
    setFieldErrors(errors);

    if (Object.keys(errors).length > 0) {
      const firstKey = Object.keys(errors)[0];
      const el = formRef.current.elements.namedItem(firstKey);
      if (el instanceof HTMLElement) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.focus();
      }
      return;
    }

    setSaving(true);
    setSaveError(null);
    try {
      await action(fd);
    } catch (err) {
      if (isRedirectError(err)) throw err;
      const msg = err instanceof Error ? err.message : "Error al guardar.";
      const isDup = /duplicate|unique|lot/i.test(msg);
      setSaveError(
        isDup
          ? `Ya existe un vehículo con el lote ${fd.get("lot") as string}. Verifica el número de lote.`
          : msg,
      );
      setSaving(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={handleSave} className="space-y-6">
      <ScrapingBanner status={scrapingStatus} />

      <VehicleFormCards
        key={scrapingStatus === "done" ? "scraped" : "initial"}
        defaults={merged}
        fieldErrors={fieldErrors}
        onClearError={clearFieldError}
        mode={scrapingStatus === "done" ? "full" : "manual"}
      />

      {saveError && (
        <p className="rounded border border-(--color-rust) bg-(--color-rust-soft) px-3 py-2 text-sm text-(--color-rust)">
          {saveError}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onBack}
          disabled={saving}
          className="btn btn-ghost"
        >
          <ArrowLeft size={16} />
          Volver
        </button>
        <button type="submit" disabled={saving} className="btn btn-copper">
          {saving ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <Save size={16} />
          )}
          Guardar
        </button>
      </div>
    </form>
  );
}
