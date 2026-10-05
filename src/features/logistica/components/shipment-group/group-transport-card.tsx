import { Card } from '@/components/ui/ui'
import { fmtDate } from '@/lib/dates'
import type { ShipmentGroupVehicle } from '../../types'

/** El valor de un campo en todos los vehículos: el mismo, «Varía», o `—` si ninguno lo tiene. */
function shared(values: (string | null)[]): string {
  const distinct = new Set(values.map((v) => v ?? ''))
  if (distinct.size > 1) {
    return 'Varía'
  }
  const [only] = [...distinct]
  return only ? only : '—'
}

/**
 * «Transporte» del embarque: naviera, puertos y fechas tal como los tienen sus vehículos (los en
 * curso; si todos terminaron, todos). La fuente es `vehicle_transport` de cada uno —no hay otra—,
 * así que donde difieren dice «Varía», y «Editar transporte» los unifica.
 */
export function GroupTransportCard({
  vehicles,
}: {
  vehicles: ShipmentGroupVehicle[]
}) {
  const t = vehicles.map((v) => v.transport)
  const rows: [string, string][] = [
    ['Naviera', shared(t.map((x) => x.carrierName))],
    ['Puerto de origen', shared(t.map((x) => x.originPortName))],
    ['Puerto de destino', shared(t.map((x) => x.destinationPortName))],
    [
      'Fecha de salida',
      shared(t.map((x) => (x.departedAt ? fmtDate(x.departedAt) : null))),
    ],
    ['Llegada estimada', shared(t.map((x) => (x.eta ? fmtDate(x.eta) : null)))],
  ]
  return (
    <Card className="px-4 py-4">
      <h2 className="mb-3 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
        Transporte
      </h2>
      <dl className="m-0 space-y-2 text-[13px]">
        {rows.map(([label, value]) => (
          <div
            key={label}
            className="flex items-baseline justify-between gap-3"
          >
            <dt className="text-(--color-ink-faint)">{label}</dt>
            <dd className="m-0 min-w-0 truncate text-right text-(--color-ink)">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}
