"use client";

import { useRef, useState, useEffect, useCallback } from "react";

const MIN_YEAR = 2025;
import { cn } from "@/lib/utils";
import { Card, Field } from "@/components/ui";
import { VehicleAuctionCard } from "./VehicleAuctionCard";
import {
  Star,
  ChevronUp,
  ChevronDown,
  Pencil,
  X,
  GripVertical,
  ImageIcon,
  Check,
} from "lucide-react";

export type VehicleFormDefaults = Partial<{
  lot: string;
  name: string;
  vin: string;
  year: string;
  transmission: string;
  color: string;
  mileage: string;
  location: string;
  engine_type: string;
  cylinders: string;
  drivetrain: string;
  fuel_type: string;
  has_key: string; // "true" | "false" | ""
  title_code: string;
  run_and_drive: string; // "true" | "false" | ""
  image_url: string;
  image_url_2: string;
  image_url_3: string;
  image_url_4: string;
  image_url_5: string;
  auction_date: string;
  auction_end_at: string;
  auction_note: string;
  sale_status: string;
  sale_flags: string[];
  price: string;
  buy_now_price: string;
  estimated_retail_value: string;
  primary_damage: string;
  secondary_damage: string;
  vehicle_type: string;
  body_style: string;
  /** Zona horaria IANA del yard (origen de la hora escrapeada). */
  yard_time_zone: string;
}>;

function InlineError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-1 text-xs text-(--color-rust)">{message}</p>;
}

interface Props {
  defaults?: VehicleFormDefaults;
  fieldErrors?: Record<string, string>;
  onClearError?: (key: string) => void;
  onIgnoreIncomplete?: () => void;
  warnEmpty?: boolean;
}

const WARN_KEYS = [
  "year",
  "mileage",
  "engine_type",
  "color",
  "transmission",
  "title_code",
  "run_and_drive",
  "primary_damage",
  "has_key",
] as const;

// ─── Image gallery ────────────────────────────────────────────────────────────

const IMAGE_KEYS = [
  "image_url",
  "image_url_2",
  "image_url_3",
  "image_url_4",
  "image_url_5",
] as const;

type ImageKey = (typeof IMAGE_KEYS)[number];

function SlotThumbnail({ url }: { url: string }) {
  const [err, setErr] = useState(false);
  useEffect(() => {
    setErr(false);
  }, [url]);

  return (
    <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded border border-(--color-line) bg-(--color-surface-2)">
      {url && !err ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt=""
          className="h-full w-full object-cover"
          onError={() => setErr(true)}
        />
      ) : (
        <ImageIcon size={20} className="text-(--color-text-muted)" />
      )}
    </div>
  );
}

function SlotPreview({ url }: { url: string }) {
  const [err, setErr] = useState(false);
  useEffect(() => {
    setErr(false);
  }, [url]);

  if (!url || err) return null;

  try {
    if (new URL(url).protocol !== "https:") return null;
  } catch {
    return null;
  }

  return (
    <div className="mt-2 overflow-hidden rounded border border-(--color-line) bg-(--color-surface-2)">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt="Vista previa"
        className="max-h-40 w-full object-contain"
        onError={() => setErr(true)}
      />
    </div>
  );
}

interface ImageGalleryProps {
  defaults: Pick<VehicleFormDefaults, ImageKey>;
  fieldErrors?: Record<string, string>;
  onClearError?: (key: string) => void;
}

function ImageGallery({
  defaults,
  fieldErrors = {},
  onClearError,
}: ImageGalleryProps) {
  const [images, setImages] = useState<string[]>([
    defaults.image_url ?? "",
    defaults.image_url_2 ?? "",
    defaults.image_url_3 ?? "",
    defaults.image_url_4 ?? "",
    defaults.image_url_5 ?? "",
  ]);

  const { image_url, image_url_2, image_url_3, image_url_4, image_url_5 } =
    defaults;
  useEffect(() => {
    setImages([
      image_url ?? "",
      image_url_2 ?? "",
      image_url_3 ?? "",
      image_url_4 ?? "",
      image_url_5 ?? "",
    ]);
  }, [image_url, image_url_2, image_url_3, image_url_4, image_url_5]);

  // Per-slot edit state: index being edited and its draft value
  const [editIdx, setEditIdx] = useState<number | null>(null);
  const [editVal, setEditVal] = useState("");

  // Drag-and-drop
  const dragFrom = useRef<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);

  const update = useCallback(
    (i: number, val: string) => {
      setImages((prev) => {
        const n = [...prev];
        n[i] = val;
        return n;
      });
      onClearError?.(IMAGE_KEYS[i]);
    },
    [onClearError],
  );

  function moveUp(i: number) {
    if (i === 0) return;
    setImages((prev) => {
      const n = [...prev];
      [n[i - 1], n[i]] = [n[i], n[i - 1]];
      return n;
    });
  }

  function moveDown(i: number) {
    if (i === 4) return;
    setImages((prev) => {
      const n = [...prev];
      [n[i + 1], n[i]] = [n[i], n[i + 1]];
      return n;
    });
  }

  function makePrimary(i: number) {
    setImages((prev) => {
      const n = [...prev];
      [n[0], n[i]] = [n[i], n[0]];
      return n;
    });
  }

  function remove(i: number) {
    setImages((prev) => {
      const n = prev.filter((_, idx) => idx !== i);
      while (n.length < 5) n.push("");
      return n;
    });
    if (editIdx === i) setEditIdx(null);
  }

  function startEdit(i: number) {
    setEditIdx(i);
    setEditVal(images[i]);
  }

  function commitEdit(i: number) {
    update(i, editVal.trim());
    setEditIdx(null);
  }

  function handleDragStart(i: number) {
    dragFrom.current = i;
  }

  function handleDragOver(e: React.DragEvent, i: number) {
    e.preventDefault();
    setDragOver(i);
  }

  function handleDrop(i: number) {
    const from = dragFrom.current;
    setDragOver(null);
    if (from === null || from === i) return;
    setImages((prev) => {
      const n = [...prev];
      const [moved] = n.splice(from, 1);
      n.splice(i, 0, moved);
      return n;
    });
    dragFrom.current = null;
  }

  function handleDragEnd() {
    dragFrom.current = null;
    setDragOver(null);
  }

  return (
    <div className="space-y-2">
      {/* Hidden inputs carry the ordered values for FormData */}
      {IMAGE_KEYS.map((key, i) => (
        <input key={key} type="hidden" name={key} value={images[i]} />
      ))}

      {images.map((url, i) => {
        const isPrimary = i === 0;
        const isEmpty = !url;
        const isEditing = editIdx === i;
        const hasError = !!fieldErrors[IMAGE_KEYS[i]];

        return (
          <div
            key={i}
            draggable={!isEmpty && !isEditing}
            onDragStart={() => handleDragStart(i)}
            onDragOver={(e) => handleDragOver(e, i)}
            onDrop={() => handleDrop(i)}
            onDragEnd={handleDragEnd}
            className={cn(
              "rounded border p-2 transition-colors",
              isPrimary && !isEmpty
                ? "border-(--color-copper) bg-amber-50/30 dark:bg-amber-900/10"
                : "border-(--color-line)",
              isEmpty && "border-dashed",
              dragOver === i && "border-(--color-copper) bg-amber-50/20",
              hasError && "border-(--color-rust)",
            )}
          >
            {isEditing ? (
              /* ── Edit mode ─────────────────────────────────── */
              <div className="space-y-2">
                <p className="text-xs font-medium text-(--color-text-muted)">
                  {isPrimary ? "Imagen principal" : `Imagen ${i + 1}`}
                </p>
                <input
                  type="url"
                  value={editVal}
                  onChange={(e) => setEditVal(e.target.value)}
                  className={cn(
                    "input w-full text-sm",
                    hasError && "border-(--color-rust)",
                  )}
                  placeholder="https://cs.copart.com/…"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      commitEdit(i);
                    }
                    if (e.key === "Escape") setEditIdx(null);
                  }}
                />
                {editVal && <SlotPreview url={editVal} />}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => commitEdit(i)}
                    className="btn btn-copper btn-sm gap-1.5"
                  >
                    <Check size={13} />
                    Guardar
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditIdx(null)}
                    className="btn btn-ghost btn-sm"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : isEmpty ? (
              /* ── Empty slot ────────────────────────────────── */
              <button
                type="button"
                onClick={() => startEdit(i)}
                className="flex w-full items-center gap-2 py-2 text-sm text-(--color-text-muted) hover:text-(--color-text)"
              >
                <ImageIcon size={16} />
                <span>Añadir imagen {i + 1}</span>
              </button>
            ) : (
              /* ── Filled slot ───────────────────────────────── */
              <div className="flex items-start gap-2">
                {/* Drag handle */}
                <button
                  type="button"
                  className="mt-1 cursor-grab touch-none text-(--color-text-muted) hover:text-(--color-text)"
                  tabIndex={-1}
                  aria-hidden
                >
                  <GripVertical size={14} />
                </button>

                {/* Thumbnail */}
                <SlotThumbnail url={url} />

                {/* URL + label */}
                <div className="min-w-0 flex-1">
                  {isPrimary && (
                    <p className="mb-0.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
                      Principal
                    </p>
                  )}
                  <p
                    className="cursor-pointer truncate text-xs text-(--color-text-muted) hover:text-(--color-text)"
                    title={url}
                    onClick={() => startEdit(i)}
                  >
                    {url}
                  </p>
                  {hasError && (
                    <p className="mt-0.5 text-xs text-(--color-rust)">
                      {fieldErrors[IMAGE_KEYS[i]]}
                    </p>
                  )}
                </div>

                {/* Action buttons */}
                <div className="flex shrink-0 flex-col gap-0.5">
                  {!isPrimary && (
                    <button
                      type="button"
                      onClick={() => makePrimary(i)}
                      title="Hacer principal"
                      className="btn btn-ghost btn-sm px-1.5 py-1 text-amber-600"
                    >
                      <Star size={13} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => moveUp(i)}
                    disabled={i === 0}
                    title="Subir"
                    className="btn btn-ghost btn-sm px-1.5 py-1"
                  >
                    <ChevronUp size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveDown(i)}
                    disabled={i === 4 || !images[i + 1]}
                    title="Bajar"
                    className="btn btn-ghost btn-sm px-1.5 py-1"
                  >
                    <ChevronDown size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => startEdit(i)}
                    title="Editar URL"
                    className="btn btn-ghost btn-sm px-1.5 py-1"
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(i)}
                    title="Eliminar"
                    className="btn btn-ghost btn-sm px-1.5 py-1 text-(--color-rust)"
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─── Main form cards component ────────────────────────────────────────────────

export function VehicleFormCards({
  defaults = {},
  fieldErrors = {},
  onClearError,
  onIgnoreIncomplete,
  warnEmpty = false,
}: Props) {
  const [warnedFields, setWarnedFields] = useState<Set<string>>(() => {
    if (!warnEmpty) return new Set<string>();
    const warned = new Set<string>();
    for (const key of WARN_KEYS) {
      if (!defaults[key as keyof VehicleFormDefaults]) warned.add(key);
    }
    return warned;
  });

  const [localYearError, setLocalYearError] = useState<string | null>(null);

  const clearWarn = useCallback((key: string) => {
    setWarnedFields((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  }, []);

  const err = (key: string) => fieldErrors[key];

  const inputCls = (key: string) =>
    cn(
      "input",
      fieldErrors[key]
        ? "border-(--color-rust)"
        : warnedFields.has(key)
          ? "border-orange-400 dark:border-orange-600"
          : "",
    );

  const selectWarnCls = (key: string) =>
    cn(
      "select",
      warnedFields.has(key) ? "border-orange-400 dark:border-orange-600" : "",
    );

  const clearOn = (key: string) => () => {
    onClearError?.(key);
    clearWarn(key);
  };

  const combinedYearError = fieldErrors.year || localYearError || undefined;

  const showIncompleteBanner =
    warnEmpty && !!onIgnoreIncomplete && warnedFields.size > 0;

  return (
    <>
      {showIncompleteBanner && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-orange-300 bg-orange-50 px-3 py-2.5 text-sm dark:border-orange-700 dark:bg-orange-950/20">
          <span className="text-orange-700 dark:text-orange-400">
            Algunos campos importantes están vacíos — se muestran en naranja.
          </span>
          <button
            type="button"
            onClick={onIgnoreIncomplete}
            className="shrink-0 rounded px-2 py-1 text-xs font-medium text-orange-700 hover:bg-orange-100 dark:text-orange-400 dark:hover:bg-orange-900/30"
          >
            Ignorar
          </button>
        </div>
      )}

      {/* ── Información del vehículo ── */}
      <Card className="p-6">
        <h2 className="mb-4 font-semibold">Información del vehículo</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Lote *">
            <input
              name="lot"
              required
              defaultValue={defaults.lot}
              className={inputCls("lot")}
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
              className={inputCls("name")}
              onChange={clearOn("name")}
            />
            <InlineError message={err("name")} />
          </Field>
          <Field label="Año">
            <input
              name="year"
              type="number"
              defaultValue={defaults.year}
              className={cn(
                "input",
                combinedYearError
                  ? "border-(--color-rust)"
                  : warnedFields.has("year")
                    ? "border-orange-400 dark:border-orange-600"
                    : "",
              )}
              onChange={(e) => {
                clearOn("year")();
                setLocalYearError(null);
                const yr = parseInt(e.target.value, 10);
                if (!isNaN(yr) && yr < MIN_YEAR) {
                  setLocalYearError(
                    `Año ${yr} no permitido. Solo vehículos del año ${MIN_YEAR} en adelante.`,
                  );
                }
              }}
            />
            <InlineError message={combinedYearError} />
          </Field>
          <Field label="Color">
            <input
              name="color"
              defaultValue={defaults.color}
              className={inputCls("color")}
              onChange={clearOn("color")}
            />
          </Field>
          <Field label="Tipo de vehículo">
            <input
              name="vehicle_type"
              defaultValue={defaults.vehicle_type}
              placeholder="Automobile, Motorcycle…"
              className="input"
            />
          </Field>
          <Field label="Carrocería (Body style)">
            <input
              name="body_style"
              defaultValue={defaults.body_style}
              placeholder="SUV, Sedan, Coupe…"
              className="input"
            />
          </Field>
          <Field label="VIN / Nº de chasis">
            <input
              name="vin"
              defaultValue={defaults.vin}
              placeholder="1HGCM82633A004352"
              className={inputCls("vin")}
              onChange={clearOn("vin")}
            />
            <InlineError message={err("vin")} />
          </Field>
        </div>
      </Card>

      {/* ── Subasta ── */}
      <VehicleAuctionCard
        defaults={defaults}
        fieldErrors={fieldErrors}
        onClearError={onClearError}
        warnedFields={warnedFields}
        onClearWarn={clearWarn}
        lotNumber={defaults.lot}
        yardTimeZone={defaults.yard_time_zone}
      />

      {/* ── Imágenes ── */}
      <Card className="p-6">
        <h2 className="mb-1 font-semibold">Imágenes</h2>
        <p className="mb-4 text-xs text-(--color-text-muted)">
          Arrastra para reordenar · ★ para cambiar la principal · máximo 5
          imágenes
        </p>
        <ImageGallery
          defaults={defaults}
          fieldErrors={fieldErrors}
          onClearError={onClearError}
        />
      </Card>

      {/* ── Detalles técnicos ── */}
      <Card className="p-6">
        <h2 className="mb-4 font-semibold">Detalles técnicos</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Transmisión (Transmission)">
            <select
              name="transmission"
              defaultValue={defaults.transmission}
              className={selectWarnCls("transmission")}
              onChange={clearOn("transmission")}
            >
              <option value="">—</option>
              <option value="automatic">Automática</option>
              <option value="manual">Manual</option>
              <option value="cvt">CVT</option>
              <option value="other">Otra</option>
            </select>
          </Field>
          <Field label="Kilometraje (Odometer)">
            <input
              name="mileage"
              type="number"
              min="0"
              step="1"
              defaultValue={defaults.mileage}
              className={inputCls("mileage")}
              onChange={clearOn("mileage")}
              placeholder="0"
            />
            <InlineError message={err("mileage")} />
          </Field>
          <Field label="Motor (Engine type)">
            <input
              name="engine_type"
              defaultValue={defaults.engine_type}
              placeholder="3.5L V-6 DOHC"
              className={inputCls("engine_type")}
              onChange={clearOn("engine_type")}
            />
          </Field>
          <Field label="Cilindros">
            <input
              name="cylinders"
              defaultValue={defaults.cylinders}
              placeholder="4, 6, ROTARY, ELECTRIC…"
              className="input"
            />
          </Field>
          <Field label="Tren motriz (Drivetrain)">
            <input
              name="drivetrain"
              defaultValue={defaults.drivetrain}
              placeholder="FWD, RWD, AWD, 4WD…"
              className="input"
            />
          </Field>
          <Field label="Combustible (Fuel type)">
            <input
              name="fuel_type"
              defaultValue={defaults.fuel_type}
              className={selectWarnCls("fuel_type")}
              placeholder="Gasoline, Electric, Hybrid…"
            />
          </Field>
          <Field label="¿Tiene llave?">
            <select
              name="has_key"
              defaultValue={defaults.has_key ?? ""}
              className={selectWarnCls("has_key")}
              onChange={clearOn("has_key")}
            >
              <option value="">—</option>
              <option value="true">Sí</option>
              <option value="false">No</option>
            </select>
          </Field>
          <Field label="Ubicación (Location)">
            <input
              name="location"
              defaultValue={defaults.location}
              placeholder="Patio / Aduana / EE.UU."
              className="input"
            />
          </Field>
        </div>
      </Card>

      {/* ── Daños ── */}
      <Card className="p-6">
        <h2 className="mb-4 font-semibold">Daños</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Daño primario">
            <input
              name="primary_damage"
              defaultValue={defaults.primary_damage}
              placeholder="Front End, Side…"
              className={inputCls("primary_damage")}
              onChange={clearOn("primary_damage")}
            />
          </Field>
          <Field label="Daño secundario">
            <input
              name="secondary_damage"
              defaultValue={defaults.secondary_damage}
              placeholder="Minor Dents/Scratches…"
              className="input"
            />
          </Field>
        </div>
      </Card>
    </>
  );
}
