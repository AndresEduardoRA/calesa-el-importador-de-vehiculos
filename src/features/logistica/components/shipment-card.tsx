import Link from 'next/link'
import { Anchor, ArrowRight, Ship } from 'lucide-react'
import { boliviaToday } from '@/lib/dates'
import { fmtDate } from '@/lib/utils'
import {
  VisitedBadgeSlot,
  VisitedDot,
  visitedCardClass,
  visitedTitleClass,
} from '@/components/ui/visited'
import {
  SHIPMENT_CARD_TONE_CLASS,
  shipmentCardHint,
} from '../lib/shipment-card-hint'
import {
  SHIPMENT_STATUS_LABEL,
  shipmentProgress,
  shipmentStatusBadgeClass,
} from '../lib/shipment-status'
import type { ShipmentListItem } from '../types'

/**
 * Card mínima de un embarque: referencia, ruta, cantidad de vehículos, ETA y
 * estado. Desde G7 es un `Link` a la página del embarque y no un `button` que
 * abría un drawer; no tenía interactivos anidados, así que la conversión no
 * cambia nada más. `onOpen` sobrevive para marcar el "visitado" en el clic.
 */
export function ShipmentCard({
  shipment,
  visitedAt,
  isLastVisited,
  onOpen,
  selected,
  onSelectedChange,
}: {
  shipment: ShipmentListItem
  /** Timestamp de la última vez que se abrió, o `null`. Lo baja el listado. */
  visitedAt: number | null
  /** Si esta es la card del "último visto" de `shipment`. Lo baja el listado. */
  isLastVisited?: boolean
  onOpen: () => void
  selected?: boolean
  onSelectedChange?: () => void
}) {
  const visited = visitedAt != null
  const progress = shipmentProgress(shipment.status)
  const hint = shipmentCardHint(shipment, boliviaToday())

  return (
    <article
      className={`card relative flex flex-col text-left transition-colors hover:border-(--color-copper) ${visitedCardClass(visited)}`}
    >
      {onSelectedChange && (
        <input
          type="checkbox"
          checked={selected ?? false}
          onChange={onSelectedChange}
          aria-label={`Seleccionar embarque ${shipment.reference ?? 'sin referencia'}`}
          className="absolute top-4 left-4 z-10 size-3.5 accent-(--color-copper)"
        />
      )}
      <Link
        href={`/logistica/embarques/${shipment.id}`}
        onClick={onOpen}
        className={`flex h-full flex-col gap-2 p-4 ${onSelectedChange ? 'pl-10' : ''}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2 font-semibold">
            <Ship size={15} className="shrink-0 text-(--color-copper)" />
            {visited && <VisitedDot />}
            <span className={`truncate ${visitedTitleClass(visited)}`}>
              {shipment.reference ?? 'Sin referencia'}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <VisitedBadgeSlot at={visitedAt} last={isLastVisited} />
            <span className={shipmentStatusBadgeClass(shipment.status)}>
              {SHIPMENT_STATUS_LABEL[shipment.status]}
            </span>
          </div>
        </div>

        {(shipment.originPortName || shipment.destinationPortName) && (
          <p className="flex items-center gap-1.5 text-sm text-(--color-ink-soft)">
            <Anchor size={12} className="shrink-0 text-(--color-ink-faint)" />
            <span className="truncate">
              {shipment.originPortName ?? '—'} →{' '}
              {shipment.destinationPortName ?? '—'}
            </span>
          </p>
        )}

        {shipment.carrierName && (
          <p className="truncate text-xs text-(--color-ink-faint)">
            {shipment.carrierName}
          </p>
        )}

        <div className="relative mt-2 h-1.5 rounded-full bg-(--color-surface-3)">
          <span
            className="absolute top-0 left-0 h-1.5 rounded-full"
            style={{ width: progress.pct, background: progress.colorVar }}
          />
        </div>
        <div className="flex items-center justify-between gap-2 text-[11px] text-(--color-ink-faint)">
          <span className="flex items-center gap-1.5">
            <Ship size={12} className="shrink-0" />
            {shipment.vehicleCount}{' '}
            {shipment.vehicleCount === 1 ? 'vehículo' : 'vehículos'}
          </span>
          {shipment.eta && <span>ETA {fmtDate(shipment.eta)}</span>}
        </div>

        <div className="mt-1 flex items-center justify-between gap-2 border-t border-(--color-surface-3) pt-3">
          <span
            className={`flex min-w-0 items-center gap-1.5 text-xs font-medium ${SHIPMENT_CARD_TONE_CLASS[hint.tone]}`}
          >
            <span className="truncate">{hint.text}</span>
          </span>
          <span className="btn btn-secondary btn-sm pointer-events-none shrink-0 py-1">
            {hint.cta}
            <ArrowRight size={12} className="shrink-0" />
          </span>
        </div>
      </Link>
    </article>
  )
}
