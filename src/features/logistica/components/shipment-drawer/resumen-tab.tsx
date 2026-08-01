import { Pencil } from 'lucide-react'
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
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <span className="text-(--color-ink-faint)">{label}</span>
      <span className="text-right font-medium">{value ?? '—'}</span>
    </div>
  )
}

export function ResumenTab({
  shipment,
  carrierName,
  originPortName,
  destinationPortName,
  canWrite,
  onEdit,
}: {
  shipment: ShipmentDetail
  carrierName: string | null
  originPortName: string | null
  destinationPortName: string | null
  canWrite: boolean
  onEdit: () => void
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="badge">
          {STATUS_LABEL[shipment.status] ?? shipment.status}
        </span>
        {canWrite && (
          <button onClick={onEdit} className="btn btn-ghost btn-sm">
            <Pencil size={13} /> Editar
          </button>
        )}
      </div>
      <div className="divide-y divide-(--color-line)">
        <Row label="Referencia" value={shipment.reference} />
        <Row label="Naviera" value={carrierName} />
        <Row label="Origen" value={originPortName} />
        <Row label="Destino" value={destinationPortName} />
        <Row label="Salida (ETD)" value={fmtDate(shipment.departureAt)} />
        <Row label="Llegada estimada (ETA)" value={fmtDate(shipment.eta)} />
        <Row label="Arribo real" value={fmtDate(shipment.arrivedAt)} />
      </div>
      {shipment.notes && (
        <p className="rounded bg-(--color-surface-2) p-2.5 text-sm text-(--color-ink-soft)">
          {shipment.notes}
        </p>
      )}
    </div>
  )
}
