import { Check, Loader2, X } from "lucide-react";
import { CopartScrapedData } from "../vehicle-wizard/types";
import { LinkedVehicle } from "./types";
import { useState } from "react";
import { createVehicleFromScrapedData } from "@/app/(app)/cotizaciones/nuevo-flujo/actions";

export function ScrapedVehicleModal({
  lot,
  data,
  onSave,
  onClose,
}: {
  lot: string;
  data: CopartScrapedData;
  onSave: (vehicle: LinkedVehicle) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(data.name ?? "");
  const [year, setYear] = useState(String(data.year ?? ""));
  const [lotVal, setLotVal] = useState(lot);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    setSaving(true);
    const res = await createVehicleFromScrapedData(lotVal, {
      ...data,
      name,
      year: Number(year) || undefined,
    });
    setSaving(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    onSave({
      id: res.id!,
      lot: lotVal,
      name,
      image_url: data.images?.[0] ?? null,
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-xl border border-(--color-line) bg-(--color-paper) shadow-xl">
        <div className="flex items-center justify-between border-b border-(--color-line) p-4">
          <h2 className="font-semibold">Vehículo importado desde Copart</h2>
          <button onClick={onClose} className="btn btn-ghost btn-sm">
            <X size={14} />
          </button>
        </div>
        <div className="space-y-3 p-4">
          {data.images?.[0] && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={data.images[0]}
              alt=""
              className="w-full rounded-lg object-cover h-36"
            />
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Lote</label>
              <input
                className="input"
                value={lotVal}
                onChange={(e) => setLotVal(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Año</label>
              <input
                className="input"
                type="number"
                value={year}
                onChange={(e) => setYear(e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Nombre</label>
              <input
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
          </div>
          {data.location && (
            <p className="text-sm text-(--color-ink-soft)">
              Ubicación: {data.location}
            </p>
          )}
          {error && <p className="text-sm text-(--color-rust)">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-(--color-line) p-4">
          <button type="button" onClick={onClose} className="btn btn-ghost">
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="btn btn-copper gap-1.5"
          >
            {saving ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Check size={14} />
            )}
            Guardar vehículo
          </button>
        </div>
      </div>
    </div>
  );
}
