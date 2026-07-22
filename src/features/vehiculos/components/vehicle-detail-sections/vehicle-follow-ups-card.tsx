import { MessageSquare } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { fmtDateTime, followUpTypeLabel } from '@/lib/utils'
import type { VehicleFollowUp } from '@/types/database'
import type { ActionResult } from '@/features/vehiculos/types'
import {
  AddVehicleFollowUp,
  EditVehicleFollowUpButton,
} from '@/features/vehiculos/components/vehicle-detail'

/** Tarjeta de seguimiento del detalle: alta de nota + lista de notas. */
export function VehicleFollowUpsCard({
  followUps,
  onAdd,
  onUpdate,
}: {
  followUps: VehicleFollowUp[]
  onAdd: (fd: FormData) => Promise<ActionResult>
  onUpdate?: (followUpId: string, fd: FormData) => Promise<ActionResult>
}) {
  return (
    <Card className="p-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-semibold">
          <MessageSquare size={16} className="text-(--color-copper)" />{' '}
          Seguimiento
        </h2>
        <AddVehicleFollowUp action={onAdd} />
      </div>
      {followUps && followUps.length > 0 ? (
        <ul className="space-y-3">
          {followUps.map((f) => (
            <li
              key={f.id}
              className="rounded border border-(--color-line) bg-(--color-surface-2) p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="badge">{followUpTypeLabel[f.type]}</span>
                <span className="ml-auto text-xs text-(--color-ink-faint)">
                  {fmtDateTime(f.happened_at)}
                </span>
                {onUpdate && (
                  <EditVehicleFollowUpButton
                    followUp={f}
                    onUpdate={(fd) => onUpdate(f.id, fd)}
                  />
                )}
              </div>
              <p className="mt-2 text-sm font-medium">{f.summary}</p>
              {f.detail && (
                <p className="mt-1 text-sm text-(--color-ink-soft)">
                  {f.detail}
                </p>
              )}
              {f.is_reminder && f.reminder_at && (
                <p className="mt-2 text-xs text-(--color-copper)">
                  ⏰ Recordatorio: {fmtDateTime(f.reminder_at)}
                </p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-(--color-ink-faint)">Sin notas todavía.</p>
      )}
    </Card>
  )
}
