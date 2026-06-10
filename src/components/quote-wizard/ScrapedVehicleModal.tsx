"use client";

import { useRef, useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import type { CopartScrapedData } from "@/app/(app)/vehiculos/actions-copart";
import { createVehicleFromForm } from "@/app/(app)/cotizaciones/nuevo/actions";
import { VehicleFormCards, type VehicleFormDefaults } from "@/components/vehicle-form-cards";
import type { LinkedVehicle } from "./types";

function scrapedToDefaults(lot: string, data?: CopartScrapedData): VehicleFormDefaults {
  if (!data) return { lot };
  return {
    lot,
    name: data.name,
    year: data.year != null ? String(data.year) : undefined,
    color: data.color,
    transmission: data.transmission,
    mileage: data.mileage != null ? String(data.mileage) : undefined,
    location: data.location,
    engine_type: data.engine_type,
    drivetrain: data.drivetrain,
    fuel_type: data.fuel_type,
    title_code: data.title_code,
    run_and_drive: String(data.run_and_drive ?? false),
    image_url: data.images?.[0],
    image_url_2: data.images?.[1],
    image_url_3: data.images?.[2],
    image_url_4: data.images?.[3],
    image_url_5: data.images?.[4],
    auction_date: data.auction_date,
    auction_end_at: data.auction_end_at,
  };
}

export function ScrapedVehicleModal({
  lot,
  data,
  sourceUrl,
  onSave,
  onClose,
}: {
  lot: string;
  data?: CopartScrapedData;
  sourceUrl?: string;
  onSave: (vehicle: LinkedVehicle) => void;
  onClose: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const defaults = scrapedToDefaults(lot, data);
  const title = data ? "Confirmar vehículo importado" : "Crear vehículo manualmente";

  async function handleSave(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!formRef.current) return;
    const fd = new FormData(formRef.current);

    const lotVal = (fd.get("lot") as string)?.trim();
    const nameVal = (fd.get("name") as string)?.trim();
    if (!lotVal) { setFieldErrors({ lot: "El lote es obligatorio." }); return; }
    if (!nameVal) { setFieldErrors({ name: "El nombre es obligatorio." }); return; }
    setFieldErrors({});

    setSaving(true);
    setError(null);
    const res = await createVehicleFromForm(fd, sourceUrl);
    setSaving(false);

    if (res.error) { setError(res.error); return; }
    const imageUrl = (fd.get("image_url") as string) || null;
    onSave({ id: res.id!, lot: lotVal, name: nameVal, image_url: imageUrl });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 pt-8">
      <div className="w-full max-w-2xl rounded-xl border border-(--color-line) bg-(--color-paper) shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-(--color-line) p-4">
          <h2 className="font-semibold">{title}</h2>
          <button onClick={onClose} className="btn btn-ghost btn-sm">
            <X size={14} />
          </button>
        </div>

        <form ref={formRef} onSubmit={handleSave}>
          <div className="max-h-[70vh] overflow-y-auto p-5 space-y-4">
            <VehicleFormCards
              defaults={defaults}
              fieldErrors={fieldErrors}
              onClearError={(k) => setFieldErrors((prev) => { const { [k]: _, ...rest } = prev; return rest; })}
              showTimezoneNote={!!data}
            />
            {error && <p className="text-sm text-(--color-rust)">{error}</p>}
          </div>

          <div className="flex justify-end gap-2 border-t border-(--color-line) p-4">
            <button type="button" onClick={onClose} className="btn btn-ghost">
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn btn-copper gap-1.5"
            >
              {saving ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Check size={14} />
              )}
              Guardar y vincular
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
