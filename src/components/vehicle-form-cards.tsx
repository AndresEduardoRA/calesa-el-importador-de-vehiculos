"use client";

import { useRef, useState, useEffect, useCallback } from "react";
import { cn } from "@/lib/utils";
import { Card, Field } from "@/components/ui";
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
  price: string;
  buy_now_price: string;
  estimated_retail_value: string;
  primary_damage: string;
  secondary_damage: string;
  vehicle_type: string;
  body_style: string;
}>;

function InlineError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-1 text-xs text-(--color-rust)">{message}</p>;
}

interface Props {
  defaults?: VehicleFormDefaults;
  fieldErrors?: Record<string, string>;
  onClearError?: (key: string) => void;
  showTimezoneNote?: boolean;
}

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
  useEffect(() => { setErr(false); }, [url]);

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
  useEffect(() => { setErr(false); }, [url]);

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

function ImageGallery({ defaults, fieldErrors = {}, onClearError }: ImageGalleryProps) {
  const [images, setImages] = useState<string[]>([
    defaults.image_url ?? "",
    defaults.image_url_2 ?? "",
    defaults.image_url_3 ?? "",
    defaults.image_url_4 ?? "",
    defaults.image_url_5 ?? "",
  ]);

  // Per-slot edit state: index being edited and its draft value
  const [editIdx, setEditIdx] = useState<number | null>(null);
  const [editVal, setEditVal] = useState("");

  // Drag-and-drop
  const dragFrom = useRef<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);

  const update = useCallback((i: number, val: string) => {
    setImages((prev) => { const n = [...prev]; n[i] = val; return n; });
    onClearError?.(IMAGE_KEYS[i]);
  }, [onClearError]);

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
        const hasError = !!(fieldErrors[IMAGE_KEYS[i]]);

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
                  className={cn("input w-full text-sm", hasError && "border-(--color-rust)")}
                  placeholder="https://cs.copart.com/…"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === "Enter") { e.preventDefault(); commitEdit(i); }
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
  showTimezoneNote = false,
}: Props) {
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
        </div>
      </Card>

      {/* ── Imágenes ── */}
      <Card className="p-6">
        <h2 className="mb-1 font-semibold">Imágenes</h2>
        <p className="mb-4 text-xs text-(--color-text-muted)">
          Arrastra para reordenar · ★ para cambiar la principal · máximo 5 imágenes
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
              className="select"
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
              className={errCls("mileage")}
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
              className="input"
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
              placeholder="Gasoline, Electric, Hybrid…"
              className="input"
            />
          </Field>
          <Field label="¿Tiene llave?">
            <select
              name="has_key"
              defaultValue={defaults.has_key ?? ""}
              className="select"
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
              className="input"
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
            {showTimezoneNote && defaults.auction_date && (
              <p className="mt-1 text-xs text-(--color-text-muted)">
                Hora convertida de EE.UU. a hora boliviana (UTC-4).
              </p>
            )}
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
            {showTimezoneNote && defaults.auction_end_at && (
              <p className="mt-1 text-xs text-(--color-text-muted)">
                Hora convertida de EE.UU. a hora boliviana (UTC-4).
              </p>
            )}
          </Field>
          <Field label="Puja actual (USD)">
            <input
              name="price"
              type="number"
              min="0"
              step="0.01"
              defaultValue={defaults.price}
              className="input"
              placeholder="0.00"
            />
          </Field>
          <Field label="Precio Buy Now (USD)">
            <input
              name="buy_now_price"
              type="number"
              min="0"
              step="0.01"
              defaultValue={defaults.buy_now_price}
              className="input"
              placeholder="0.00"
            />
          </Field>
          <Field label="Valor retail estimado (USD)">
            <input
              name="estimated_retail_value"
              type="number"
              min="0"
              step="0.01"
              defaultValue={defaults.estimated_retail_value}
              className="input"
              placeholder="0.00"
            />
          </Field>
          <Field label="Código de título">
            <input
              name="title_code"
              defaultValue={defaults.title_code}
              placeholder="SC, CERT OF TITLE…"
              className="input"
            />
          </Field>
          <Field label="Run &amp; Drive">
            <select
              name="run_and_drive"
              defaultValue={defaults.run_and_drive ?? ""}
              className="select"
            >
              <option value="">—</option>
              <option value="true">Sí</option>
              <option value="false">No</option>
            </select>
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
