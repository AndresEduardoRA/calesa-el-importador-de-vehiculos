"use client";

import { useState } from "react";
import { Check, Loader2, X, ChevronLeft, ChevronRight } from "lucide-react";
import type { CopartScrapedData } from "@/app/(app)/vehiculos/actions-copart";
import { createVehicleFromScrapedData } from "@/app/(app)/cotizaciones/nuevo-flujo/actions";
import type { LinkedVehicle } from "./types";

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
  const [lotVal, setLotVal] = useState(lot);
  const [name, setName] = useState(data.name ?? "");
  const [year, setYear] = useState(String(data.year ?? ""));
  const [color, setColor] = useState(data.color ?? "");
  const [transmission, setTransmission] = useState(data.transmission ?? "");
  const [mileage, setMileage] = useState(String(data.mileage ?? ""));
  const [location, setLocation] = useState(data.location ?? "");
  const [auctionDate, setAuctionDate] = useState(data.auction_date ?? "");
  const [auctionEndAt, setAuctionEndAt] = useState(data.auction_end_at ?? "");
  const [imgIdx, setImgIdx] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const images = data.images ?? [];

  async function handleSave() {
    setSaving(true);
    const res = await createVehicleFromScrapedData(lotVal, {
      ...data,
      name: name || undefined,
      year: Number(year) || undefined,
      color: color || undefined,
      transmission: (transmission as CopartScrapedData["transmission"]) || undefined,
      mileage: Number(mileage) || undefined,
      location: location || undefined,
      auction_date: auctionDate || undefined,
      auction_end_at: auctionEndAt || undefined,
    });
    setSaving(false);
    if (res.error) { setError(res.error); return; }
    onSave({ id: res.id!, lot: lotVal, name, image_url: images[0] ?? null });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 pt-8">
      <div className="w-full max-w-lg rounded-xl border border-(--color-line) bg-(--color-paper) shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-(--color-line) p-4">
          <h2 className="font-semibold">Confirmar vehículo importado</h2>
          <button onClick={onClose} className="btn btn-ghost btn-sm"><X size={14} /></button>
        </div>

        <div className="p-5 space-y-4">
          {/* Image gallery */}
          {images.length > 0 && (
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={images[imgIdx]}
                alt=""
                className="h-48 w-full rounded-lg object-cover"
              />
              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => setImgIdx((i) => Math.max(0, i - 1))}
                    disabled={imgIdx === 0}
                    className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-black/40 p-1 text-white disabled:opacity-30"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setImgIdx((i) => Math.min(images.length - 1, i + 1))}
                    disabled={imgIdx === images.length - 1}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/40 p-1 text-white disabled:opacity-30"
                  >
                    <ChevronRight size={16} />
                  </button>
                  <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1">
                    {images.map((_, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setImgIdx(i)}
                        className={`h-1.5 rounded-full transition-all ${i === imgIdx ? "w-4 bg-white" : "w-1.5 bg-white/50"}`}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Fields */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Lote *</label>
              <input className="input" value={lotVal} onChange={(e) => setLotVal(e.target.value)} />
            </div>
            <div>
              <label className="label">Año</label>
              <input className="input" type="number" value={year} onChange={(e) => setYear(e.target.value)} placeholder="2023" />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Nombre *</label>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Toyota RAV4 2023" />
            </div>
            <div>
              <label className="label">Color</label>
              <input className="input" value={color} onChange={(e) => setColor(e.target.value)} placeholder="Blanco" />
            </div>
            <div>
              <label className="label">Transmisión</label>
              <select className="select" value={transmission} onChange={(e) => setTransmission(e.target.value)}>
                <option value="">—</option>
                <option value="automatic">Automática</option>
                <option value="manual">Manual</option>
                <option value="cvt">CVT</option>
                <option value="other">Otra</option>
              </select>
            </div>
            <div>
              <label className="label">Kilometraje</label>
              <input className="input" type="number" value={mileage} onChange={(e) => setMileage(e.target.value)} placeholder="0" />
            </div>
            <div>
              <label className="label">Ubicación</label>
              <input className="input" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Dallas, TX" />
            </div>
            <div>
              <label className="label">Fecha subasta</label>
              <input className="input" type="date" value={auctionDate} onChange={(e) => setAuctionDate(e.target.value)} />
            </div>
            <div>
              <label className="label">Fin de subasta</label>
              <input className="input" type="datetime-local" value={auctionEndAt} onChange={(e) => setAuctionEndAt(e.target.value)} />
            </div>
          </div>

          {error && <p className="text-sm text-(--color-rust)">{error}</p>}
        </div>

        <div className="flex justify-end gap-2 border-t border-(--color-line) p-4">
          <button type="button" onClick={onClose} className="btn btn-ghost">Cancelar</button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !lotVal.trim() || !name.trim()}
            className="btn btn-copper gap-1.5"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            Guardar y vincular
          </button>
        </div>
      </div>
    </div>
  );
}
