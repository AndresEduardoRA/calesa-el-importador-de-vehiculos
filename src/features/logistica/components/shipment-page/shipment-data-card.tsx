'use client'

import { Pencil } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { fmtDate } from '@/lib/utils'
import type { ShipmentDetail } from '../../types'

const STATUS_LABEL: Record<string, string> = {
  planned: 'Planificado',
  in_transit: 'En tránsito',
  arrived: 'Arribado',
  closed: 'Cerrado',
}

function Row({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-(--color-surface-3) py-2.5 last:border-b-0">
      <span className="shrink-0 text-[12.5px] text-(--color-ink-faint)">
        {label}
      </span>
      <span className="min-w-0 truncate text-right text-[12.5px] font-medium text-(--color-ink)">
        {value ?? '—'}
      </span>
    </div>
  )
}

/**
 * `Datos del embarque` — la tarjeta derecha del prototipo. Absorbe el
 * `ResumenTab` del drawer retirado: mismos campos, ahora en una tarjeta de
 * página en vez de una pestaña.
 */
export function ShipmentDataCard({
  shipment,
  canWrite,
  onEdit,
}: {
  shipment: ShipmentDetail
  canWrite: boolean
  onEdit: () => void
}) {
  return (
    <Card className="px-4 py-4">
      <div className="mb-3 flex items-center gap-2.5">
        <h2 className="text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
          Datos del embarque
        </h2>
        <span className="flex-1" />
        {canWrite && (
          <button
            type="button"
            onClick={onEdit}
            className="flex items-center gap-1 text-[11.5px] font-medium text-(--color-copper-ink) hover:underline"
          >
            <Pencil size={11} /> Editar
          </button>
        )}
      </div>
      <div>
        <Row label="Estado" value={STATUS_LABEL[shipment.status] ?? null} />
        <Row label="Naviera" value={shipment.carrierName} />
        <Row label="Origen" value={shipment.originPortName} />
        <Row label="Destino" value={shipment.destinationPortName} />
        <Row label="Salida (ETD)" value={fmtDate(shipment.departureAt)} />
        <Row label="Llegada (ETA)" value={fmtDate(shipment.eta)} />
        <Row label="Arribo real" value={fmtDate(shipment.arrivedAt)} />
      </div>
      {shipment.notes && (
        <p className="mt-3 rounded-lg bg-(--color-surface-3) p-2.5 text-[12.5px] text-(--color-ink-soft)">
          {shipment.notes}
        </p>
      )}
    </Card>
  )
}
