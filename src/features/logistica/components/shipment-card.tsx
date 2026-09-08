import Link from 'next/link'
import { Anchor, Ship } from 'lucide-react'
import { fmtDate } from '@/lib/utils'
import {
  VisitedBadgeSlot,
  VisitedDot,
  visitedCardClass,
  visitedTitleClass,
} from '@/components/ui/visited'
import type { ShipmentListItem } from '../types'

const STATUS_LABEL: Record<string, string> = {
  planned: 'Planificado',
  in_transit: 'En tránsito',
  arrived: 'Arribado',
  closed: 'Cerrado',
}

const STATUS_STYLE: Record<string, React.CSSProperties> = {
  planned: {
    color: 'var(--color-ink-soft)',
    background: 'var(--color-surface-2)',
    borderColor: 'transparent',
  },
  in_transit: {
    color: 'var(--color-copper-ink)',
    background: 'var(--color-copper-soft)',
    borderColor: 'transparent',
  },
  arrived: {
    color: 'var(--color-pine-ink)',
    background: 'var(--color-pine-soft)',
    borderColor: 'transparent',
  },
  closed: {
    color: 'var(--color-ink-faint)',
    background: 'var(--color-surface-2)',
    borderColor: 'transparent',
  },
}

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
}: {
  shipment: ShipmentListItem
  /** Timestamp de la última vez que se abrió, o `null`. Lo baja el listado. */
  visitedAt: number | null
  /** Si esta es la card del "último visto" de `shipment`. Lo baja el listado. */
  isLastVisited?: boolean
  onOpen: () => void
}) {
  const visited = visitedAt != null

  return (
    <Link
      href={`/logistica/embarques/${shipment.id}`}
      onClick={onOpen}
      className={`card flex flex-col gap-2 p-4 text-left transition-colors hover:border-(--color-copper) ${visitedCardClass(visited)}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold">
          <Ship size={15} className="shrink-0 text-(--color-copper)" />
          {visited && <VisitedDot />}
          <span className={`truncate ${visitedTitleClass(visited)}`}>
            {shipment.reference ?? 'Sin referencia'}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <VisitedBadgeSlot at={visitedAt} last={isLastVisited} />
          <span className="badge" style={STATUS_STYLE[shipment.status]}>
            {STATUS_LABEL[shipment.status] ?? shipment.status}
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

      <div className="mt-1 flex items-center justify-between text-xs text-(--color-ink-faint)">
        <span>
          {shipment.vehicleCount}{' '}
          {shipment.vehicleCount === 1 ? 'vehículo' : 'vehículos'}
        </span>
        {shipment.eta && <span>ETA {fmtDate(shipment.eta)}</span>}
      </div>
    </Link>
  )
}
