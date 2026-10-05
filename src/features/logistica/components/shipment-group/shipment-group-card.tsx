import Link from 'next/link'
import { ChevronRight, Ship } from 'lucide-react'
import {
  describeNames,
  describeRange,
  shipmentGroupHref,
} from '../../lib/shipment-groups'
import type { ShipmentGroupSummary } from '../../types'

/**
 * Una tarjeta de la hoja de embarques: la referencia, cuántos vehículos, la naviera y los puertos
 * de sus vehículos (todas las distintas: la fuente es el transporte de cada uno) y su salida y
 * llegada estimada. Lleva a la página del embarque.
 */
export function ShipmentGroupCard({ group }: { group: ShipmentGroupSummary }) {
  const carriers = describeNames(group.carrierNames)
  const origins = describeNames(group.originPortNames)
  const destinations = describeNames(group.destinationPortNames)
  const route =
    origins || destinations
      ? `${origins ?? '—'} → ${destinations ?? '—'}`
      : null
  const departed = describeRange(group.firstDeparted, group.lastDeparted)
  const eta = describeRange(group.firstEta, group.lastEta)

  return (
    <Link
      href={shipmentGroupHref(group.reference)}
      data-shipment-group={group.reference}
      className="card flex items-center gap-3.5 px-4 py-3.5 hover:border-(--color-line-strong) sm:px-5"
    >
      <Ship size={18} className="shrink-0 text-(--color-ink-faint)" />
      <div className="min-w-0 flex-1">
        <p className="tabular m-0 truncate text-[14.5px] font-semibold text-(--color-ink)">
          {group.reference}
        </p>
        <p className="m-0 mt-0.5 truncate text-[12.5px] text-(--color-ink-soft)">
          {[
            group.vehicleCount === 1
              ? '1 vehículo'
              : `${group.vehicleCount} vehículos`,
            carriers,
            route,
          ]
            .filter((p) => p != null)
            .join(' · ')}
        </p>
        {(departed || eta) && (
          <p className="m-0 mt-0.5 truncate text-[12px] text-(--color-ink-faint)">
            {[
              departed ? `Salida ${departed}` : null,
              eta ? `Llegada estimada ${eta}` : null,
            ]
              .filter((p) => p != null)
              .join(' · ')}
          </p>
        )}
      </div>
      <ChevronRight size={15} className="shrink-0 text-(--color-ink-faint)" />
    </Link>
  )
}
