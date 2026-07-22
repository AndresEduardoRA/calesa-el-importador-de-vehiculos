'use client'

import { useState } from 'react'
import { ExternalLink, AlertTriangle, CalendarClock } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Card, Field } from '@/components/ui/ui'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { formatInTimeZone } from 'date-fns-tz'
import {
  DEFAULT_YARD_TZ,
  ZONES,
  type ZoneKey,
  instantToZonedInput,
  zonedInputToInstant,
} from '@/lib/dates'
import type { VehicleFormDefaults } from './types'

// ─── Estados de Copart ──────────────────────────────────────────────────────
// Copart no tiene un único estado: el lote tiene un estado de ciclo (uno solo)
// y modalidades de venta que pueden coexistir.

const SALE_STATUS_OPTIONS = [
  { value: 'FUTURE', label: 'Futura' },
  { value: 'PRE_BID', label: 'Puja preliminar' },
  { value: 'LIVE', label: 'En subasta' },
  { value: 'SOLD', label: 'Vendida' },
  { value: 'NO_SALE', label: 'No vendida' },
  { value: 'PENDING', label: 'Pendiente de aprobación' },
  { value: 'CANCELLED', label: 'Cancelada' },
  { value: 'UNKNOWN', label: 'Desconocido' },
] as const

const SALE_FLAG_OPTIONS = [
  { value: 'BUY_NOW', label: 'Compra inmediata' },
  { value: 'PRE_BID_OPEN', label: 'Puja preliminar abierta' },
  { value: 'HAS_RESERVE', label: 'Con reserva' },
  { value: 'PURE_SALE', label: 'Sin reserva' },
] as const

const RUN_AND_DRIVE_OPTIONS = [
  { value: '', label: '—' },
  { value: 'true', label: 'Sí' },
  { value: 'false', label: 'No' },
] as const

// ─── Zonas horarias ─────────────────────────────────────────────────────────
// `auction_end_at` se guarda como INSTANTE UTC. El picker edita la hora de pared
// en la zona activa (por defecto la del yard); al cambiar se reconvierte al
// instante con los helpers de @/lib/dates (única fuente de verdad).

// ────────────────────────────────────────────────────────────────────────────

interface VehicleAuctionCardProps {
  defaults?: Pick<
    VehicleFormDefaults,
    | 'buy_now_price'
    | 'estimated_retail_value'
    | 'auction_date'
    | 'auction_end_at'
    | 'title_code'
    | 'run_and_drive'
    | 'auction_note'
    | 'sale_status'
    | 'sale_flags'
  >
  fieldErrors?: Record<string, string>
  onClearError?: ((key: string) => void) | undefined
  warnedFields?: Set<string>
  onClearWarn?: (key: string) => void
  /** Número de lote para construir el enlace al lote oficial en Copart. */
  lotNumber?: string | undefined
  /** Zona horaria IANA del yard (origen de la hora escrapeada). */
  yardTimeZone?: string | undefined
}

export function VehicleAuctionCard({
  defaults = {},
  fieldErrors = {},
  onClearError,
  warnedFields,
  onClearWarn,
  lotNumber,
  yardTimeZone,
}: VehicleAuctionCardProps) {
  const yardTz = yardTimeZone || DEFAULT_YARD_TZ

  // Fuente de la verdad: el INSTANTE UTC de fin de subasta (Date absoluto).
  const [auctionEnd, setAuctionEnd] = useState<Date | null>(() => {
    const iso = defaults.auction_end_at
    if (!iso) {
      return null
    }
    const d = new Date(iso)
    return isNaN(d.getTime()) ? null : d
  })
  const [zone] = useState<ZoneKey>('yard')

  const errCls = (key: string) =>
    cn(
      'input',
      fieldErrors[key]
        ? 'border-(--color-rust)'
        : warnedFields?.has(key)
          ? 'border-orange-400 dark:border-orange-600'
          : '',
    )
  const selectWarnCls = (key: string) =>
    cn(
      'select',
      warnedFields?.has(key) ? 'border-orange-400 dark:border-orange-600' : '',
    )
  const pickerCls = (key: string) =>
    cn(
      fieldErrors[key]
        ? 'picker-error'
        : warnedFields?.has(key)
          ? 'picker-warn'
          : '',
    )
  const clearOn = (key: string) => () => {
    onClearError?.(key)
    onClearWarn?.(key)
  }

  // El picker de fin se edita en la zona activa (por defecto la del yard); la
  // fuente de verdad sigue siendo el INSTANTE UTC.
  const activeZone = ZONES.find((z) => z.key === zone)!
  const displayTz = activeZone.tz ?? yardTz
  const endDisplay = auctionEnd
    ? instantToZonedInput(auctionEnd.toISOString(), displayTz)
    : null

  function handleEndChange(v: Date | null) {
    if (!v) {
      setAuctionEnd(null)
      clearOn('auction_end_at')()
      return
    }
    // Lo que el usuario edita está en la zona activa → volvemos al instante UTC.
    setAuctionEnd(zonedInputToInstant(v, displayTz))
    clearOn('auction_end_at')()
  }

  const copartUrl = lotNumber ? `https://www.copart.com/lot/${lotNumber}` : null

  const currentFlags = new Set(defaults.sale_flags ?? [])

  return (
    <Card className="p-6">
      <h2 className="mb-4 font-semibold">Subasta</h2>

      {/* price / buy_now_price / estimated_retail_value — saved from scrape, not shown */}
      <input
        type="hidden"
        name="buy_now_price"
        defaultValue={defaults.buy_now_price ?? ''}
      />
      <input
        type="hidden"
        name="estimated_retail_value"
        defaultValue={defaults.estimated_retail_value ?? ''}
      />

      {/* Hidden inputs: instante UTC + zona del yard (para el display) + fecha
          de calendario del yard derivada del instante. */}
      <input
        type="hidden"
        name="auction_date"
        value={
          auctionEnd
            ? formatInTimeZone(auctionEnd, yardTz, 'yyyy-MM-dd')
            : (defaults.auction_date ?? '')
        }
      />
      <input
        type="hidden"
        name="auction_end_at"
        value={auctionEnd ? auctionEnd.toISOString() : ''}
      />
      <input type="hidden" name="yard_time_zone" value={yardTz} />

      {/* ── Aviso Copart ── */}
      {copartUrl && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm dark:border-amber-700 dark:bg-amber-950/20">
          <AlertTriangle
            size={16}
            className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400"
          />
          <div className="text-amber-800 dark:text-amber-300">
            <span className="font-semibold">Importante:</span> revisa la página
            oficial del lote en Copart antes de confirmar fechas y estado.{' '}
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

        {/* <div className="grid gap-4 sm:grid-cols-2"> */}
        {/* <Field label="Fecha de subasta">
      <DateTimePicker
        mode="date"
        value={auctionDate}
        onChange={handleDateChange}
        placeholder="Selecciona la fecha"
        className={pickerCls("auction_date")}
      />
      <InlineError message={err("auction_date")} />
    </Field> */}

        <Field label="Hora de fin de subasta">
          <DateTimePicker
            mode="datetime"
            value={endDisplay}
            onChange={handleEndChange}
            placeholder="Selecciona fecha y hora"
            className={pickerCls('auction_end_at')}
          />
          <p className="mt-1 text-xs text-(--color-ink-faint)">
            Editando en{' '}
            <span className="font-medium text-(--color-ink)">
              {activeZone.short}
            </span>
            .
          </p>
        </Field>
        {/* </div> */}

        {/* {auctionEnd && (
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
  )} */}
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        {/* ── Estado de ciclo (uno solo) ── */}
        <Field label="Estado de venta">
          <select
            name="sale_status"
            defaultValue={defaults.sale_status || 'UNKNOWN'}
            className={selectWarnCls('sale_status')}
            onChange={clearOn('sale_status')}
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
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {SALE_FLAG_OPTIONS.map((f) => (
              <label
                key={f.value}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-(--color-line) bg-(--color-surface-2) px-3 py-1 text-xs font-medium text-(--color-ink-soft) transition-colors hover:border-(--color-copper) has-[:checked]:border-(--color-copper) has-[:checked]:bg-(--color-copper-soft) has-[:checked]:text-(--color-copper-dark)"
              >
                <input
                  type="checkbox"
                  name="sale_flags"
                  value={f.value}
                  defaultChecked={currentFlags.has(f.value)}
                  className="sr-only"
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
            className={errCls('title_code')}
            onChange={clearOn('title_code')}
          />
        </Field>

        <Field label="Run &amp; Drive">
          <SegmentedControl
            name="run_and_drive"
            defaultValue={defaults.run_and_drive ?? ''}
            options={RUN_AND_DRIVE_OPTIONS}
            size="sm"
            onChange={clearOn('run_and_drive')}
            {...(warnedFields?.has('run_and_drive')
              ? { className: 'border-orange-400 dark:border-orange-600' }
              : {})}
          />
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
  )
}
