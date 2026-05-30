"use client";

import { useState, useRef } from "react";
import { Loader2, Save, ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card, Field } from "@/components/ui";
import type { StateRow } from "@/types/database";
import { MediaPreview } from "./MediaPreview";
import { validateVehicleForm } from "./utils";
import type { VehicleValues } from "./types";

function InlineError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-1 text-xs text-(--color-rust)">{message}</p>;
}

export function VehicleFormStep({
  merged,
  action,
  onBack,
}: {
  merged: VehicleValues;
  states: StateRow[];
  action: (fd: FormData) => Promise<void>;
  onBack: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  // Controlled so MediaPreview updates on change
  const [imageUrl, setImageUrl] = useState(merged.image_url);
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
      {/* ── Información del vehículo ── */}
      <Card className="p-6">
        <h2 className="mb-4 font-semibold">Información del vehículo</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Lote *">
            <input
              name="lot"
              required
              defaultValue={merged.lot}
              className={cn(
                "input",
                fieldErrors.lot && "border-(--color-rust)",
              )}
              onChange={() => clearFieldError("lot")}
            />
            <InlineError message={fieldErrors.lot} />
          </Field>
          <Field label="Nombre *">
            <input
              name="name"
              required
              defaultValue={merged.name}
              placeholder="Toyota RAV4 2025"
              className={cn(
                "input",
                fieldErrors.name && "border-(--color-rust)",
              )}
              onChange={() => clearFieldError("name")}
            />
            <InlineError message={fieldErrors.name} />
          </Field>
          <Field label="Año">
            <input
              name="year"
              type="number"
              defaultValue={merged.year}
              className={cn(
                "input",
                fieldErrors.year && "border-(--color-rust)",
              )}
              onChange={() => clearFieldError("year")}
            />
            <InlineError message={fieldErrors.year} />
          </Field>
          <Field label="Color">
            <input name="color" defaultValue={merged.color} className="input" />
          </Field>
          <div className="sm:col-span-2">
            <Field label="URL de imagen">
              <input
                name="image_url"
                type="url"
                value={imageUrl}
                placeholder="https://…"
                className={cn(
                  "input",
                  fieldErrors.image_url && "border-(--color-rust)",
                )}
                onChange={(e) => {
                  setImageUrl(e.target.value);
                  clearFieldError("image_url");
                }}
              />
              <MediaPreview url={imageUrl} />
              <InlineError message={fieldErrors.image_url} />
            </Field>
          </div>
        </div>
      </Card>

      {/* ── Detalles técnicos ── */}
      <Card className="p-6">
        <h2 className="mb-4 font-semibold">Detalles técnicos</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="VIN">
            <input
              name="vin"
              defaultValue={merged.vin}
              maxLength={17}
              className={cn(
                "input",
                fieldErrors.vin && "border-(--color-rust)",
              )}
              onChange={() => clearFieldError("vin")}
            />
            <InlineError message={fieldErrors.vin} />
          </Field>
          <Field label="Transmisión">
            <select
              name="transmission"
              defaultValue={merged.transmission}
              className="select"
            >
              <option value="">—</option>
              <option value="automatic">Automática</option>
              <option value="manual">Manual</option>
              <option value="cvt">CVT</option>
              <option value="other">Otra</option>
            </select>
          </Field>
          <Field
            label="Precio (USD)"
            hint="Se actualiza automáticamente con cada cotización"
          >
            <input
              name="price"
              type="number"
              step="0.01"
              min="0"
              defaultValue={merged.price}
              className={cn(
                "input",
                fieldErrors.price && "border-(--color-rust)",
              )}
              onChange={() => clearFieldError("price")}
            />
            <InlineError message={fieldErrors.price} />
          </Field>
          <Field label="Ubicación">
            <input
              name="location"
              defaultValue={merged.location}
              placeholder="Patio / Aduana / EE.UU."
              className="input"
            />
          </Field>
        </div>
      </Card>

      {/* ── Subasta ── */}
      <Card className="p-6">
        <h2 className="mb-4 font-semibold">Subasta</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Fecha de subasta">
            <input
              name="auction_date"
              type="date"
              defaultValue={merged.auction_date}
              className={cn(
                "input",
                fieldErrors.auction_date && "border-(--color-rust)",
              )}
              onChange={() => clearFieldError("auction_date")}
            />
            <InlineError message={fieldErrors.auction_date} />
          </Field>
          <Field
            label="Fin de subasta (fecha y hora)"
            hint="El sistema procesa el fin automáticamente."
          >
            <input
              name="auction_end_at"
              type="datetime-local"
              defaultValue={merged.auction_end_at}
              className={cn(
                "input",
                fieldErrors.auction_end_at && "border-(--color-rust)",
              )}
              onChange={() => clearFieldError("auction_end_at")}
            />
            <InlineError message={fieldErrors.auction_end_at} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Nota de subasta">
              <textarea
                name="auction_note"
                rows={2}
                defaultValue={merged.auction_note}
                className="textarea"
              />
            </Field>
          </div>
        </div>
      </Card>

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
