"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Card, Field } from "@/components/ui";
import { MediaPreview } from "@/components/vehicle-wizard/MediaPreview";

export type VehicleFormDefaults = Partial<{
  lot: string;
  name: string;
  price: string;
  year: string;
  transmission: string;
  color: string;
  vin: string;
  location: string;
  image_url: string;
  auction_date: string;
  auction_end_at: string;
  auction_note: string;
}>;

function InlineError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-1 text-xs text-(--color-rust)">{message}</p>;
}

interface Props {
  defaults?: VehicleFormDefaults;
  fieldErrors?: Record<string, string>;
  onClearError?: (key: string) => void;
}

export function VehicleFormCards({
  defaults = {},
  fieldErrors = {},
  onClearError,
}: Props) {
  const [imageUrl, setImageUrl] = useState(defaults.image_url ?? "");

  const err = (key: string) => fieldErrors[key];
  const errCls = (key: string) =>
    cn("input", fieldErrors[key] && "border-(--color-rust)");
  const clearOn = (key: string) => () => onClearError?.(key);

  return (
    <>
      {/* ── Información del vehículo ── */}
      <Card className="p-6">
        <h2 className="mb-4 font-semibold">Información del vehículo</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Lote *">
            <input
              name="lot"
              required
              defaultValue={defaults.lot}
              className={errCls("lot")}
              onChange={clearOn("lot")}
            />
            <InlineError message={err("lot")} />
          </Field>
          <Field label="Nombre *">
            <input
              name="name"
              required
              defaultValue={defaults.name}
              placeholder="Toyota RAV4 2025"
              className={errCls("name")}
              onChange={clearOn("name")}
            />
            <InlineError message={err("name")} />
          </Field>
          <Field label="Año">
            <input
              name="year"
              type="number"
              defaultValue={defaults.year}
              className={errCls("year")}
              onChange={clearOn("year")}
            />
            <InlineError message={err("year")} />
          </Field>
          <Field label="Color">
            <input name="color" defaultValue={defaults.color} className="input" />
          </Field>
          <div className="sm:col-span-2">
            <Field label="URL de imagen">
              <input
                name="image_url"
                type="url"
                value={imageUrl}
                placeholder="https://…"
                className={errCls("image_url")}
                onChange={(e) => {
                  setImageUrl(e.target.value);
                  onClearError?.("image_url");
                }}
              />
              <MediaPreview url={imageUrl} />
              <InlineError message={err("image_url")} />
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
              defaultValue={defaults.vin}
              maxLength={17}
              className={errCls("vin")}
              onChange={clearOn("vin")}
            />
            <InlineError message={err("vin")} />
          </Field>
          <Field label="Transmisión">
            <select
              name="transmission"
              defaultValue={defaults.transmission}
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
              defaultValue={defaults.price}
              className={errCls("price")}
              onChange={clearOn("price")}
            />
            <InlineError message={err("price")} />
          </Field>
          <Field label="Ubicación">
            <input
              name="location"
              defaultValue={defaults.location}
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
              defaultValue={defaults.auction_date}
              className={errCls("auction_date")}
              onChange={clearOn("auction_date")}
            />
            <InlineError message={err("auction_date")} />
          </Field>
          <Field
            label="Fin de subasta (fecha y hora)"
            hint="El sistema procesa el fin automáticamente."
          >
            <input
              name="auction_end_at"
              type="datetime-local"
              defaultValue={defaults.auction_end_at}
              className={errCls("auction_end_at")}
              onChange={clearOn("auction_end_at")}
            />
            <InlineError message={err("auction_end_at")} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Nota de subasta">
              <textarea
                name="auction_note"
                rows={2}
                defaultValue={defaults.auction_note}
                className="textarea"
              />
            </Field>
          </div>
        </div>
      </Card>
    </>
  );
}
