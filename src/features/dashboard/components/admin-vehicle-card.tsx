import Link from 'next/link'
import {
  AlertTriangle,
  Bell,
  Clock,
  Landmark,
  LayoutGrid,
  Ship,
} from 'lucide-react'
import { Card, StatePill } from '@/components/ui/ui'
import {
  boardHref,
  customsHref,
  isSignalUrgent,
  shipmentHref,
  signalLabel,
  vehicleHref,
} from '@/features/dashboard/lib/admin-alert-display'
import type { WorkBucket } from '@/features/dashboard/lib/admin-work-queue'
import type {
  AdminAlertRow,
  AdminAlertSignal,
} from '@/features/dashboard/queries/admin-operations'

const SIGNAL_ICON: Record<AdminAlertSignal['kind'], React.ReactNode> = {
  blocked: <AlertTriangle size={13} />,
  stale: <Clock size={13} />,
  eta_due: <Ship size={13} />,
  tax_due: <Landmark size={13} />,
}

/** El CTA principal cambia según de qué lado está la pelota. */
const PRIMARY_CTA: Record<WorkBucket, string> = {
  cola: 'Revisar documentos',
  tercero: 'Ver bloqueo',
}

/**
 * Tarjeta de un vehículo con alertas: objeto, señales y sus CTA.
 *
 * No reusa `EventCard` de agenda a propósito: esa tarjeta es date-céntrica
 * (título + fecha + nota) y esta es estado-céntrica (estado, antigüedad,
 * bloqueo, viaje). Sí reusa `Card` y `StatePill`.
 *
 * Ningún CTA construye UI nueva: todos navegan a superficies que ya existen
 * — la página del vehículo (cuyo `StateChanger` ya muestra los motivos de
 * bloqueo), el tablero filtrado, y los drawers de embarque y nacionalización
 * vía su param `?open=`.
 */
export function AdminVehicleCard({
  row,
  bucket,
  notifCount = 0,
}: {
  row: AdminAlertRow
  bucket: WorkBucket
  notifCount?: number
}) {
  const urgent = row.signals.some(isSignalUrgent)

  return (
    <Card
      className={`p-4 ${
        urgent ? 'border-(--color-rust)/40 bg-(--color-rust-soft)' : ''
      }`}
    >
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="badge">Lote {row.lot}</span>
        <StatePill name={row.stateName} color={row.stateColor} />
        {notifCount > 0 && (
          <span
            className="badge inline-flex items-center gap-1 border-transparent"
            style={{
              background: 'var(--color-copper-soft)',
              color: 'var(--color-copper-dark)',
            }}
            title={`${notifCount} notificación(es) sin leer de este vehículo`}
          >
            <Bell size={11} /> {notifCount}
          </span>
        )}
      </div>

      <Link
        href={vehicleHref(row.vehicleId)}
        className="block truncate font-semibold hover:text-(--color-copper)"
      >
        {row.name}
      </Link>

      <ul className="mt-2 space-y-1">
        {row.signals.map((signal) => (
          <li
            key={signal.kind}
            className="flex items-start gap-1.5 text-sm text-(--color-ink-soft)"
          >
            <span className="mt-0.5 shrink-0 text-(--color-ink-faint)">
              {SIGNAL_ICON[signal.kind]}
            </span>
            <span className="min-w-0">{signalLabel(signal)}</span>
          </li>
        ))}
      </ul>

      <div className="mt-3 flex flex-wrap gap-2">
        <Link
          href={vehicleHref(row.vehicleId)}
          className="btn btn-sm btn-copper"
        >
          {PRIMARY_CTA[bucket]}
        </Link>
        <Link href={boardHref(row.lot)} className="btn btn-sm btn-ghost gap-1">
          <LayoutGrid size={13} /> Tablero
        </Link>
        {row.shipment && (
          <Link
            href={shipmentHref(row.shipment.id)}
            className="btn btn-sm btn-ghost gap-1"
          >
            <Ship size={13} /> Embarque
          </Link>
        )}
        {row.customs && (
          <Link
            href={customsHref(row.customs.id)}
            className="btn btn-sm btn-ghost gap-1"
          >
            <Landmark size={13} /> Declaración
          </Link>
        )}
      </div>
    </Card>
  )
}
