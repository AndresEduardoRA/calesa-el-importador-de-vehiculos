"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Calculator, Pencil, Trash2, GripVertical, X, Star, Upload, Loader2, ImageOff } from "lucide-react";
import { fmtUsd } from "@/lib/utils";
import { useLive } from "@/features/live/components/live-provider";
import { CatalogVehicleModal } from "@/features/cotizaciones/components/catalog/catalog-vehicle-modal";
import { cotizarHref } from "@/features/cotizaciones/components/catalog/catalog-items-view";
import {
  deleteVehicle,
  addCatalogImage,
  deleteCatalogImage,
  reorderCatalogImages,
} from "@/features/configuracion/actions/catalog-actions";
import { createClient } from "@/lib/supabase/client";
import { uploadCatalogImageByHash } from "@/lib/catalog-images";
import type { CatalogCategory, CatalogVehicle, CatalogVehicleImage } from "@/types/database";

const FUEL_LABEL: Record<string, string> = {
  electric: "Eléctrico",
  hybrid: "Híbrido",
  plugin_hybrid: "Híbrido enchufable",
  gasoline: "Gasolina",
  diesel: "Diésel",
  other: "Otro",
};

function ImageGallery({
  vehicleId,
  initialImages,
}: {
  vehicleId: string;
  initialImages: CatalogVehicleImage[];
}) {
  const router = useRouter();
  const [images, setImages] = useState(initialImages);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  function handleDragStart(i: number) {
    setDragIndex(i);
  }

  function handleDragOver(e: React.DragEvent, i: number) {
    e.preventDefault();
    setOverIndex(i);
  }

  async function handleDrop(e: React.DragEvent, i: number) {
    e.preventDefault();
    const from = dragIndex;
    if (from === null || from === i) {
      setDragIndex(null);
      setOverIndex(null);
      return;
    }
    const next = [...images];
    const [item] = next.splice(from, 1);
    next.splice(i, 0, item);
    const withOrder = next.map((img, idx) => ({ ...img, sort_order: idx }));
    setImages(withOrder);
    setDragIndex(null);
    setOverIndex(null);
    const res = await reorderCatalogImages(withOrder.map(({ id, sort_order }) => ({ id, sort_order })));
    if (res.error) toast.error(res.error);
  }

  function handleDragEnd() {
    setDragIndex(null);
    setOverIndex(null);
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setUploading(true);
    const supabase = createClient();
    let order = images.length;
    for (const file of files) {
      try {
        // Nombrado por hash de contenido: dedupe automático.
        const { url } = await uploadCatalogImageByHash(supabase, file);
        const res = await addCatalogImage(vehicleId, url, order);
        if (res.error) { toast.error(res.error); continue; }
        order++;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Error al subir imagen");
      }
    }
    setUploading(false);
    if (e.target) e.target.value = "";
    router.refresh();
  }

  async function removeImage(img: CatalogVehicleImage) {
    if (!confirm("¿Eliminar esta imagen?")) return;
    const res = await deleteCatalogImage(img.id);
    if (res.error) { toast.error(res.error); return; }
    setImages((prev) => prev.filter((x) => x.id !== img.id));
  }

  return (
    <div className="card p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Imágenes</h3>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="btn btn-ghost btn-sm gap-1"
        >
          {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
          Subir
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={handleFileChange}
        />
      </div>

      {images.length === 0 ? (
        <p className="py-4 text-center text-sm italic text-(--color-ink-faint)">
          Sin imágenes. Usa &ldquo;Subir&rdquo; para agregar.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {images.map((img, i) => (
            <div
              key={img.id}
              draggable
              onDragStart={() => handleDragStart(i)}
              onDragOver={(e) => handleDragOver(e, i)}
              onDrop={(e) => handleDrop(e, i)}
              onDragEnd={handleDragEnd}
              className={`group relative overflow-hidden rounded-lg border transition-all ${
                overIndex === i && dragIndex !== i
                  ? "border-(--color-copper) ring-1 ring-(--color-copper)"
                  : "border-(--color-line)"
              } ${dragIndex === i ? "opacity-40" : ""}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.url} alt={`Foto ${i + 1}`} className="aspect-video w-full object-cover" />
              <div className="absolute left-1.5 top-1.5 cursor-grab rounded bg-black/60 p-0.5 text-white opacity-0 transition-opacity group-hover:opacity-100">
                <GripVertical size={14} />
              </div>
              {i === 0 && (
                <span className="absolute bottom-1.5 left-1.5 flex items-center gap-0.5 rounded bg-(--color-copper)/90 px-1.5 py-0.5 text-[0.6rem] font-semibold text-white">
                  <Star size={9} fill="currentColor" /> Principal
                </span>
              )}
              <button
                type="button"
                onClick={() => removeImage(img)}
                className="btn absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full border-0 bg-black/60 p-0 text-white opacity-0 transition-opacity hover:bg-red-600 group-hover:opacity-100"
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-(--color-ink-faint)">
        {images.length} imagen{images.length !== 1 ? "es" : ""} · Arrastrá para reordenar · La primera es la principal
      </p>
    </div>
  );
}

export function CatalogItemDetail({
  vehicle,
  categories,
  categoryName,
  canManage,
  images = [],
}: {
  vehicle: CatalogVehicle;
  categories: CatalogCategory[];
  categoryName: string | null;
  canManage: boolean;
  images?: CatalogVehicleImage[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const live = useLive();

  async function remove() {
    if (!confirm(`¿Eliminar "${vehicle.description}"?`)) return;
    const res = await deleteVehicle(vehicle.id);
    if (res.error) return toast.error(res.error);
    toast.success("Vehículo eliminado");
    router.push(`/catalogo-china/${vehicle.category_id}`);
  }

  const customFields = vehicle.custom_fields &&
    typeof vehicle.custom_fields === "object" &&
    !Array.isArray(vehicle.custom_fields)
    ? Object.entries(vehicle.custom_fields as Record<string, unknown>)
    : [];

  const rows: { label: string; value: string }[] = [
    {
      label: "Compra China",
      value: vehicle.purchase_price_china != null ? fmtUsd(vehicle.purchase_price_china, live) : "—",
    },
    { label: "FOB", value: vehicle.fob_usd != null ? fmtUsd(vehicle.fob_usd, live) : "—" },
    { label: "Modelo", value: vehicle.model || "—" },
    {
      label: "Condición",
      value: vehicle.condition === "new" ? "Nuevo" : vehicle.condition === "used" ? "Usado" : "—",
    },
    { label: "Año", value: vehicle.year != null ? String(vehicle.year) : "—" },
    {
      label: "Combustible",
      value: vehicle.fuel_type ? (FUEL_LABEL[vehicle.fuel_type] ?? vehicle.fuel_type) : "—",
    },
    { label: "Dimensiones", value: vehicle.dimensions || "—" },
    {
      label: "Cantidad / 40HQ",
      value: vehicle.qty_per_40hq != null ? String(vehicle.qty_per_40hq) : "—",
    },
    { label: "Categoría", value: categoryName ?? "—" },
    ...customFields.map(([key, val]) => ({ label: key, value: String(val ?? "—") })),
  ];

  // First image for display in header (if any)
  const coverUrl = images[0]?.url ?? null;

  return (
    <div className="space-y-4">
      <div className="card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            {coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={coverUrl}
                alt={vehicle.description}
                className="mb-3 aspect-video w-full max-w-sm rounded-lg object-cover"
              />
            ) : (
              <div className="mb-3 flex aspect-video w-full max-w-sm items-center justify-center gap-2 rounded-lg bg-(--color-surface-3) text-(--color-ink-faint)">
                <ImageOff size={18} />
                <span className="text-xs">Sin imagen</span>
              </div>
            )}
            <h2 className="text-lg font-semibold">{vehicle.description}</h2>
            {!vehicle.is_active && (
              <span className="badge badge-rust mt-1 text-[11px]">Inactivo</span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link href={cotizarHref(vehicle)} className="btn btn-copper btn-sm">
              <Calculator size={14} /> Cotizar
            </Link>
            {canManage && (
              <>
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="btn btn-ghost btn-sm"
                >
                  <Pencil size={14} /> Editar
                </button>
                <button
                  type="button"
                  onClick={remove}
                  className="btn btn-ghost btn-sm text-(--color-rust)"
                >
                  <Trash2 size={14} />
                </button>
              </>
            )}
          </div>
        </div>

        <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {rows.map((r) => (
            <div
              key={r.label}
              className="flex justify-between gap-3 border-b border-(--color-line) pb-2"
            >
              <dt className="text-sm text-(--color-ink-soft)">{r.label}</dt>
              <dd className="text-sm font-medium tabular-nums">{r.value}</dd>
            </div>
          ))}
        </dl>

        {vehicle.note && (
          <p className="mt-4 whitespace-pre-line text-sm text-(--color-ink-soft)">
            {vehicle.note}
          </p>
        )}
      </div>

      {canManage && (
        <ImageGallery vehicleId={vehicle.id} initialImages={images} />
      )}

      {!canManage && images.length > 0 && (
        <div className="card p-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {images.map((img, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={img.id}
                src={img.url}
                alt={`Foto ${i + 1}`}
                className="aspect-video w-full rounded-lg object-cover border border-(--color-line)"
              />
            ))}
          </div>
        </div>
      )}

      {canManage && editing && (
        <CatalogVehicleModal
          open
          onClose={() => setEditing(false)}
          categories={categories}
          defaultCategoryId={vehicle.category_id}
          vehicle={vehicle}
        />
      )}
    </div>
  );
}
