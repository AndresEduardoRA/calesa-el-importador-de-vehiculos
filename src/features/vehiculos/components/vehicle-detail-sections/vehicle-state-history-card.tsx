import { History } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { fmtDateTime } from '@/lib/utils'
import type {
  StateHistoryRow,
  VehicleStateFull,
} from '@/features/vehiculos/queries/vehicle-detail'

/** Tarjeta de historial de cambios de estado del vehículo (solo lectura). */
export function VehicleStateHistoryCard({
  history,
  allStates,
}: {
  history: StateHistoryRow[]
  allStates: VehicleStateFull[]
}) {
  const stateName = (sid: string | null) =>
    allStates.find((st) => st.id === sid)?.name ?? '—'

  return (
    <Card className="p-5">
      <h2 className="mb-3 flex items-center gap-2 font-semibold">
        <History size={16} className="text-(--color-copper)" /> Historial de
        estados
      </h2>
      {history && history.length > 0 ? (
        <ol className="space-y-3">
          {history.map((h) => (
            <li key={h.id} className="flex gap-3 text-sm">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-(--color-copper)" />
              <div>
                <p>
                  <span className="text-(--color-ink-faint)">
                    {stateName(h.from_state_id)}
                  </span>{' '}
                  →{' '}
                  <span className="font-medium">
                    {stateName(h.to_state_id)}
                  </span>
                </p>
                <p className="text-xs text-(--color-ink-faint)">
                  {fmtDateTime(h.changed_at)}
                </p>
                {h.note && (
                  <p className="mt-0.5 text-xs text-(--color-ink-soft)">
                    {h.note}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-(--color-ink-faint)">
          Sin cambios de estado.
        </p>
      )}
    </Card>
  )
}
