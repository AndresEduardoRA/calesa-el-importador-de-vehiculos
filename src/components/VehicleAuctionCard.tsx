"use client";

import { useState } from "react";
import DatePicker from "react-date-picker";
import DateTimePicker from "react-datetime-picker";
import { fromZonedTime, toZonedTime } from "date-fns-tz";
import { ExternalLink, AlertTriangle, CalendarClock } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card, Field } from "@/components/ui";

function InlineError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-1 text-xs text-(--color-rust)">{message}</p>;
}

// ─── Estados de Copart ──────────────────────────────────────────────────────
// Copart no tiene un único estado: el lote tiene un estado de ciclo (uno solo)
// y modalidades de venta que pueden coexistir.

const SALE_STATUS_OPTIONS = [
  { value: "FUTURE", label: "Futura" },
  { value: "PRE_BID", label: "Puja preliminar" },
  { value: "LIVE", label: "En subasta" },
  { value: "SOLD", label: "Vendida" },
  { value: "NO_SALE", label: "No vendida" },
  { value: "PENDING", label: "Pendiente de aprobación" },
  { value: "CANCELLED", label: "Cancelada" },
  { value: "UNKNOWN", label: "Desconocido" },
] as const;

const SALE_FLAG_OPTIONS = [
  { value: "BUY_NOW", label: "Compra inmediata" },
  { value: "PRE_BID_OPEN", label: "Puja preliminar abierta" },
  { value: "HAS_RESERVE", label: "Con reserva" },
  { value: "PURE_SALE", label: "Sin reserva" },
] as const;

// ─── Zonas horarias (sólo visualización) ────────────────────────────────────
// La hora se guarda tal cual viene del yard. Las equivalencias se recalculan
// SIEMPRE desde la hora original del yard (no acumulativo).

const DEFAULT_YARD_TZ = "America/Los_Angeles";

const ZONES = [
  { key: "yard", short: "Hora del yard", tz: null },
  { key: "bolivia", short: "Bolivia (UTC-4)", tz: "America/La_Paz" },
  { key: "chile", short: "Chile", tz: "America/Santiago" },
] as const;

type ZoneKey = (typeof ZONES)[number]["key"];

/** Reinterpreta la hora de pared de `d` desde `fromTz` hacia `toTz`. */
function convertZone(d: Date, fromTz: string, toTz: string): Date {
  return toZonedTime(fromZonedTime(d, fromTz), toTz);
}

const humanFmt = new Intl.DateTimeFormat("es-BO", {
  weekday: "short",
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const formatHuman = (d: Date) => humanFmt.format(d);

// ─── Parse / serialize (sin conversión automática de zona) ──────────────────
// Tratamos los strings escrapeados como "hora de pared" literal: los segmentos
// se muestran exactamente como vienen, sin desplazar por la zona del navegador.

const pad = (n: number) => String(n).padStart(2, "0");

function parseDateOnly(v?: string | null): Date | null {
  if (!v) return null;
  const m = v.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return isNaN(d.getTime()) ? null : d;
}

function parseDateTime(v?: string | null): Date | null {
  if (!v) return null;
  const m = v.match(/(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (!m) return parseDateOnly(v);
  const d = new Date(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    Number(m[4]),
    Number(m[5]),
  );
  return isNaN(d.getTime()) ? null : d;
}

function formatDateOnly(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatDateTime(d: Date): string {
  return `${formatDateOnly(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ────────────────────────────────────────────────────────────────────────────

interface Props {
  defaults?: Partial<{
    price: string;
    buy_now_price: string;
    estimated_retail_value: string;
    auction_date: string;
    auction_end_at: string;
    title_code: string;
    run_and_drive: string;
    auction_note: string;
    sale_status: string;
    sale_flags: string[];
  }>;
  fieldErrors?: Record<string, string>;
  onClearError?: (key: string) => void;
  warnedFields?: Set<string>;
  onClearWarn?: (key: string) => void;
  /** Número de lote para construir el enlace al lote oficial en Copart. */
  lotNumber?: string;
  /** Zona horaria IANA del yard (origen de la hora escrapeada). */
  yardTimeZone?: string;
}

export function VehicleAuctionCard({
  defaults = {},
  fieldErrors = {},
  onClearError,
  warnedFields,
  onClearWarn,
  lotNumber,
  yardTimeZone,
}: Props) {
  const yardTz = yardTimeZone || DEFAULT_YARD_TZ;

  // Fuente de la verdad: hora de pared ORIGINAL del yard.
  const [auctionDate, setAuctionDate] = useState<Date | null>(() =>
    parseDateOnly(defaults.auction_date),
  );
  const [auctionEnd, setAuctionEnd] = useState<Date | null>(() =>
    parseDateTime(defaults.auction_end_at),
  );
  const [zone, setZone] = useState<ZoneKey>("yard");

  const err = (key: string) => fieldErrors[key];
  const errCls = (key: string) =>
    cn(
      "input",
      fieldErrors[key]
        ? "border-(--color-rust)"
        : warnedFields?.has(key)
          ? "border-orange-400 dark:border-orange-600"
          : "",
    );
  const selectWarnCls = (key: string) =>
    cn(
      "select",
      warnedFields?.has(key) ? "border-orange-400 dark:border-orange-600" : "",
    );
  const pickerCls = (key: string) =>
    cn(
      fieldErrors[key]
        ? "picker-error"
        : warnedFields?.has(key)
          ? "picker-warn"
          : "",
    );
  const clearOn = (key: string) => () => {
    onClearError?.(key);
    onClearWarn?.(key);
  };

  // El picker de fin se edita en la zona activa; la fuente sigue siendo el yard.
  const activeZone = ZONES.find((z) => z.key === zone)!;
  const activeTz = activeZone.tz;
  const toDisplay = (d: Date) => (activeTz ? convertZone(d, yardTz, activeTz) : d);
  const endDisplay = auctionEnd ? toDisplay(auctionEnd) : null;

  function handleEndChange(value: unknown) {
    const v = Array.isArray(value) ? value[0] : (value as Date | null);
    if (!v) {
      setAuctionEnd(null);
      clearOn("auction_end_at")();
      return;
    }
    // Lo que el usuario edita está en la zona activa → volvemos a la del yard.
    setAuctionEnd(activeTz ? convertZone(v, activeTz, yardTz) : v);
    clearOn("auction_end_at")();
  }

  function handleDateChange(value: unknown) {
    const v = Array.isArray(value) ? value[0] : (value as Date | null);
    setAuctionDate(v ?? null);
    clearOn("auction_date")();
  }

  const copartUrl = lotNumber
    ? `https://www.copart.com/lot/${lotNumber}`
    : null;

  const currentFlags = new Set(defaults.sale_flags ?? []);

  return (
    <Card className="p-6">
      <h2 className="mb-4 font-semibold">Subasta</h2>

      {/* price / buy_now_price / estimated_retail_value — saved from scrape, not shown */}
      <input type="hidden" name="price" defaultValue={defaults.price ?? ""} />
      <input type="hidden" name="buy_now_price" defaultValue={defaults.buy_now_price ?? ""} />
      <input type="hidden" name="estimated_retail_value" defaultValue={defaults.estimated_retail_value ?? ""} />

      {/* Hidden inputs: serializamos la hora ORIGINAL del yard. */}
      <input
        type="hidden"
        name="auction_date"
        value={auctionDate ? formatDateOnly(auctionDate) : ""}
      />
      <input
        type="hidden"
        name="auction_end_at"
        value={auctionEnd ? formatDateTime(auctionEnd) : ""}
      />

      {/* ── Aviso Copart ── */}
      {copartUrl && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm dark:border-amber-700 dark:bg-amber-950/20">
          <AlertTriangle
            size={16}
            className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400"
          />
          <div className="text-amber-800 dark:text-amber-300">
            <span className="font-semibold">Importante:</span> revisa la página
            oficial del lote en Copart antes de confirmar fechas y estado.{" "}
            <a
              href={copartUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium underline underline-offset-2 hover:text-amber-900 dark:hover:text-amber-200"
            >
              Abrir lote {lotNumber}
              <ExternalLink size={13} />
            </a>
          </div>
        </div>
      )}

{/* ── Programación de la subasta (fecha + hora) ── */}
<section className="mb-4 rounded-xl border border-(--color-line) bg-(--color-surface-2)/40 p-4">
  <div className="mb-3 flex items-center gap-2">
    <CalendarClock size={16} className="text-(--color-copper)" />
    <h3 className="text-sm font-semibold">Programación de la subasta</h3>
    <span
      className="ml-auto rounded-full border border-(--color-line) px-2 py-0.5 text-[11px] text-(--color-ink-faint)"
      title="Zona horaria del yard (origen de la hora)"
    >
      Yard · {yardTz}
    </span>
  </div>

  <div className="grid gap-4 sm:grid-cols-2">
    <Field label="Fecha de subasta">
      <DatePicker
        value={auctionDate}
        onChange={handleDateChange}
        format="dd/MM/yyyy"
        locale="es-BO"
        calendarIcon={null}
        clearIcon={null}
        disableCalendar
        dayPlaceholder="dd"
        monthPlaceholder="mm"
        yearPlaceholder="aaaa"
        className={pickerCls("auction_date")}
      />
      <InlineError message={err("auction_date")} />
    </Field>

    <Field
      label="Hora de fin de subasta"
      // hint="Edita por teclado o con las flechas ↑↓ en cada segmento."
    >
      <DateTimePicker
        value={endDisplay}
        onChange={handleEndChange}
        format="dd/MM/yyyy HH:mm"
        locale="es-BO"
        calendarIcon={null}
        clearIcon={null}
        disableCalendar
        disableClock
        dayPlaceholder="dd"
        monthPlaceholder="mm"
        yearPlaceholder="aaaa"
        hourPlaceholder="hh"
        minutePlaceholder="mm"
        className={pickerCls("auction_end_at")}
      />
      <p className="mt-1 text-xs text-(--color-ink-faint)">
        Editando en{" "}
        <span className="font-medium text-(--color-ink)">
          {activeZone.short}
        </span>
        .
      </p>
    </Field>
  </div>

  {auctionEnd && (
    <div className="mt-4">
      <p className="mb-1.5 text-xs font-medium text-(--color-ink-faint)">
        Hora de fin en cada zona — toca una para editarla en esa zona
      </p>
      <div className="grid gap-1.5 sm:grid-cols-3">
        {ZONES.map((z) => {
          const display = z.tz
            ? convertZone(auctionEnd, yardTz, z.tz)
            : auctionEnd;
          const active = z.key === zone;
          return (
            <button
              key={z.key}
              type="button"
              onClick={() => setZone(z.key)}
              aria-pressed={active}
              className={cn(
                "rounded-lg border px-3 py-2 text-left transition-colors",
                active
                  ? "border-(--color-copper) bg-amber-50/40 dark:bg-amber-900/15"
                  : "border-(--color-line) hover:border-(--color-line-strong)",
              )}
            >
              <span className="block text-[11px] font-medium uppercase tracking-wide text-(--color-ink-faint)">
                {z.short}
              </span>
              <span className="mt-0.5 block text-sm font-semibold tabular">
                {formatHuman(display)}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-[11px] text-(--color-ink-faint)">
        Se guarda la hora del yard. Las otras zonas son sólo referencia.
      </p>
    </div>
  )}
</section>

      <div className="grid gap-4 sm:grid-cols-2">
        {/* ── Estado de ciclo (uno solo) ── */}
        <Field label="Estado de venta">
          <select
            name="sale_status"
            defaultValue={defaults.sale_status || "UNKNOWN"}
            className={selectWarnCls("sale_status")}
            onChange={clearOn("sale_status")}
          >
            {SALE_STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>

        {/* ── Modalidades de venta (varias a la vez) ── */}
        <Field label="Modalidades de venta">
          <div className="flex flex-col gap-1.5 pt-0.5">
            {SALE_FLAG_OPTIONS.map((f) => (
              <label
                key={f.value}
                className="flex items-center gap-2 text-sm text-(--color-text)"
              >
                <input
                  type="checkbox"
                  name="sale_flags"
                  value={f.value}
                  defaultChecked={currentFlags.has(f.value)}
                  className="h-4 w-4 rounded border-(--color-line-strong) accent-(--color-copper)"
                />
                {f.label}
              </label>
            ))}
          </div>
        </Field>

        <Field label="Código de título">
          <input
            name="title_code"
            defaultValue={defaults.title_code}
            placeholder="SC, CERT OF TITLE…"
            className={errCls("title_code")}
            onChange={clearOn("title_code")}
          />
        </Field>

        <Field label="Run &amp; Drive">
          <select
            name="run_and_drive"
            defaultValue={defaults.run_and_drive ?? ""}
            className={selectWarnCls("run_and_drive")}
            onChange={clearOn("run_and_drive")}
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
  );
}
