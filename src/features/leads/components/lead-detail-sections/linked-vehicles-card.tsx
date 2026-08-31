import Link from 'next/link'
import { Car } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import type { LeadDetail } from '@/features/leads/queries/lead-detail'

export function LinkedVehiclesCard({
  vehicles,
}: {
  vehicles: LeadDetail['vehicles']
}) {
  return (
    <Card className="p-5">
      <h2 className="mb-4 flex items-center gap-2 font-semibold">
        <Car size={16} className="text-(--color-copper)" />
        Vehículos vinculados
      </h2>
      {vehicles.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {vehicles.map((v) => (
            <Link
              key={v.id}
              href={`/vehiculos/usa/${v.id}`}
              className="rounded border border-(--color-line) bg-(--color-surface-2) p-3 transition-colors hover:border-(--color-copper)"
            >
              <p className="text-xs text-(--color-ink-faint)">Lote {v.lot}</p>
              <p className="text-sm font-medium">{v.name}</p>
            </Link>
          ))}
        </div>
      ) : (
        <p className="text-sm text-(--color-ink-faint)">
          Ningún vehículo vinculado.
        </p>
      )}
    </Card>
  )
}
