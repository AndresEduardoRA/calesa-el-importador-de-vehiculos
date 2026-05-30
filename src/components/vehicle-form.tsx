"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save } from "lucide-react";
import { Card, Field } from "@/components/ui";
import type { Vehicle } from "@/types/database";

export function VehicleForm({
  action,
  defaults,
}: {
  action: (fd: FormData) => Promise<void>;
  defaults?: Partial<Vehicle>;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(fd: FormData) {
    setSaving(true);
    setError(null);
    try {
      await action(fd);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al guardar");
      setSaving(false);
    }
  }

  const toLocal = (iso?: string | null) =>
    iso ? new Date(iso).toISOString().slice(0, 16) : "";

  return (
    <form action={onSubmit} className="space-y-6">
      <Card className="p-6">
        <h2 className="mb-4 font-semibold">Información del vehículo</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Lote *">
            <input
              name="lot"
              required
              defaultValue={defaults?.lot ?? ""}
              className="input"
            />
          </Field>
          <Field label="Nombre *">
            <input
              name="name"
              required
              defaultValue={defaults?.name ?? ""}
              className="input"
              placeholder="Toyota RAV4 2021"
            />
          </Field>
          <Field
            label="Precio (USD)"
            hint="Se actualiza automáticamente con cada cotización"
          >
            <input
              name="price"
              type="number"
              step="0.01"
              defaultValue={defaults?.price ?? ""}
              className="input"
            />
          </Field>
          <Field label="Año">
            <input
              name="year"
              type="number"
              defaultValue={defaults?.year ?? ""}
              className="input"
            />
          </Field>
          <Field label="Transmisión">
            <select
              name="transmission"
              defaultValue={defaults?.transmission ?? ""}
              className="select"
            >
              <option value="">—</option>
              <option value="automatic">Automática</option>
              <option value="manual">Manual</option>
              <option value="cvt">CVT</option>
              <option value="other">Otra</option>
            </select>
          </Field>
          <Field label="Color">
            <input
              name="color"
              defaultValue={defaults?.color ?? ""}
              className="input"
            />
          </Field>
          <Field label="VIN">
            <input
              name="vin"
              defaultValue={defaults?.vin ?? ""}
              className="input"
            />
          </Field>
          <Field label="Ubicación">
            <input
              name="location"
              defaultValue={defaults?.location ?? ""}
              className="input"
              placeholder="Patio / Aduana / EE.UU."
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label="URL de imagen">
              <input
                name="image_url"
                type="url"
                defaultValue={defaults?.image_url ?? ""}
                className="input"
                placeholder="https://…"
              />
            </Field>
          </div>
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="mb-4 font-semibold">Subasta</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Fecha de subasta">
            <input
              name="auction_date"
              type="date"
              defaultValue={defaults?.auction_date ?? ""}
              className="input"
            />
          </Field>
          <Field
            label="Fin de subasta (fecha y hora)"
            hint="El sistema procesa el fin automáticamente."
          >
            <input
              name="auction_end_at"
              type="datetime-local"
              defaultValue={toLocal(defaults?.auction_end_at)}
              className="input"
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Nota de subasta">
              <textarea
                name="auction_note"
                rows={2}
                defaultValue={defaults?.auction_note ?? ""}
                className="textarea"
              />
            </Field>
          </div>
        </div>
      </Card>

      {error && (
        <p className="rounded border border-(--color-rust) bg-(--color-rust-soft) px-3 py-2 text-sm text-(--color-rust)">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={() => router.back()}
          className="btn btn-ghost"
        >
          Cancelar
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
