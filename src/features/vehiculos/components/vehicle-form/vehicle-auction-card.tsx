'use client'

import { useState } from 'react'
import {
  ExternalLink,
  AlertTriangle,
  CalendarClock,
  Settings2,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { Card, Field } from '@/components/ui/ui'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { formatInTimeZone } from 'date-fns-tz'
import {
  DEFAULT_YARD_TZ,
  formatAuctionInstant,
  instantToZonedInput,
  zonedInputToInstant,
} from '@/lib/dates'
import type { VehicleFormDefaults } from './types'
import { AuctionDetailsModal } from './auction-details-modal'

// ─── Zonas horarias ─────────────────────────────────────────────────────────
// `auction_end_at` se guarda como INSTANTE UTC. La edición MANUAL se hace en
// hora de Bolivia (fija y explícita, no la del navegador) porque es como piensa
// el asesor; al cambiar se reconvierte al instante con los helpers de
// @/lib/dates (única fuente de verdad). El scraper sigue produciendo el instante
// desde la hora de pared del yard: es otro camino y no se toca.
const EDIT_TZ = 'America/La_Paz'

// `auction_date` es sólo una etiqueta de calendario DEL YARD (misma semántica
// que escribe el scraper), por eso se deriva con `yardTz` y no con `EDIT_TZ`.
// El readout de abajo muestra día + hora del yard para que ese desfase nunca sea
// silencioso.

// ────────────────────────────────────────────────────────────────────────────

interface VehicleAuctionCardProps {
  defaults?: Pick<
    VehicleFormDefaults,
    | 'buy_now_price'
    | 'estimated_retail_value'
    | 'auction_date'
    | 'auction_end_at'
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

  // Detalles secundarios: viven en estado (no como inputs nativos) porque se
  // editan dentro de un Modal que usa portal y se desmonta al cerrarse. Los
  // <input type="hidden"> de abajo son los que llegan al FormData.
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [saleStatus, setSaleStatus] = useState(
    defaults.sale_status || 'UNKNOWN',
  )
  const [saleFlags, setSaleFlags] = useState<string[]>(
    defaults.sale_flags ?? [],
  )
  const [auctionNote, setAuctionNote] = useState(defaults.auction_note ?? '')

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

  // El picker edita la hora de pared de Bolivia; la fuente de verdad sigue
  // siendo el INSTANTE UTC.
  const endDisplay = auctionEnd
    ? instantToZonedInput(auctionEnd.toISOString(), EDIT_TZ)
    : null

  function handleEndChange(v: Date | null) {
    if (!v) {
      setAuctionEnd(null)
      clearOn('auction_end_at')()
      return
    }
    // Lo que el usuario edita es hora de Bolivia → volvemos al instante UTC.
    setAuctionEnd(zonedInputToInstant(v, EDIT_TZ))
    clearOn('auction_end_at')()
  }

  function toggleFlag(value: string) {
    setSaleFlags((prev) =>
      prev.includes(value) ? prev.filter((f) => f !== value) : [...prev, value],
    )
  }

  const copartUrl = lotNumber ? `https://www.copart.com/lot/${lotNumber}` : null

  // Cuántos detalles hay puestos, para que lo que queda oculto tras el botón no
  // pase desapercibido.
  const detailsCount =
    saleFlags.length +
    (auctionNote.trim() ? 1 : 0) +
    (saleStatus && saleStatus !== 'UNKNOWN' ? 1 : 0)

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

      {/* Detalles secundarios editados en el modal (fuera del <form> por el
          portal), reemitidos aquí dentro para que `new FormData(form)` los vea. */}
      <input type="hidden" name="sale_status" value={saleStatus} />
      {saleFlags.map((f) => (
        <input key={f} type="hidden" name="sale_flags" value={f} />
      ))}
      <input type="hidden" name="auction_note" value={auctionNote} />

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
      <section className="rounded-xl border border-(--color-line) bg-(--color-surface-2)/40 p-4">
        <div className="mb-3 flex items-center gap-2">
          <CalendarClock size={16} className="text-(--color-copper)" />
          <h3 className="text-sm font-semibold">Programación de la subasta</h3>
          <button
            type="button"
            onClick={() => setDetailsOpen(true)}
            className="btn btn-ghost btn-sm ml-auto gap-1.5"
            aria-label="Detalles de la subasta"
            title="Estado, modalidades y nota de subasta"
          >
            <Settings2 size={15} />
            {detailsCount > 0 && (
              <span className="text-xs tabular-nums">{detailsCount}</span>
            )}
          </button>
        </div>

        <Field label="Fecha y hora de fin de subasta">
          <DateTimePicker
            inline
            mode="datetime"
            value={endDisplay}
            onChange={handleEndChange}
            className={`${pickerCls('auction_end_at')}w-full`}
          />
          <p className="mt-1.5 text-xs text-(--color-ink-faint)">
            Editando en{' '}
            <span className="font-medium text-(--color-ink)">
              hora de Bolivia
            </span>{' '}
            (UTC-4).
          </p>
          {auctionEnd && (
            <p className="text-xs text-(--color-ink-faint)">
              ≈ {formatAuctionInstant(auctionEnd.toISOString(), yardTz)} hora
              yard ({yardTz})
            </p>
          )}
        </Field>
      </section>

      <AuctionDetailsModal
        open={detailsOpen}
        onClose={() => setDetailsOpen(false)}
        saleStatus={saleStatus}
        onSaleStatusChange={(v) => {
          setSaleStatus(v)
          clearOn('sale_status')()
        }}
        saleFlags={saleFlags}
        onToggleFlag={toggleFlag}
        auctionNote={auctionNote}
        onAuctionNoteChange={setAuctionNote}
        statusWarned={warnedFields?.has('sale_status') ?? false}
      />
    </Card>
  )
}
