import { MessageSquare } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { fmtDateTime, followUpTypeLabel } from '@/lib/utils'
import {
  AddFollowUp,
  EditFollowUpButton,
  FollowUpDetail,
} from '@/features/leads/components/lead-detail'
import type { ActionResult } from '@/features/leads/types'
import type { FollowUp } from '@/types/database'

export function FollowUpsCard({
  followUps,
  canWriteLead,
  profileId,
  isAdvisorOwner,
  onAddFollowUp,
  buildUpdateAction,
}: {
  followUps: FollowUp[]
  /** `can_write_lead()`: creador o asesor con acceso vigente. Gatea alta de
   * seguimiento — ya no `isAdmin`: `follow_ups: insertar` no tiene bypass de
   * rol. */
  canWriteLead: boolean
  profileId: string
  /** `is_lead_owner()`: acceso `owner` vigente. Gatea editar el seguimiento
   * de OTRO asesor junto con `profileId === f.advisor_id` — mismo predicado
   * que `follow_ups: editar`, que tampoco tiene ya bypass de rol. */
  isAdvisorOwner: boolean
  onAddFollowUp: (fd: FormData) => Promise<ActionResult>
  buildUpdateAction: (
    followUpId: string,
  ) => (fd: FormData) => Promise<ActionResult>
}) {
  return (
    <Card className="p-5">
      <div className="mb-1 flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-semibold">
          <MessageSquare size={16} className="text-(--color-copper)" />
          Seguimiento
          {followUps.length > 0 && (
            <span className="rounded-full bg-(--color-surface-3) px-2 py-0.5 text-xs text-(--color-ink-soft)">
              {followUps.length}
            </span>
          )}
        </h2>
        {canWriteLead && <AddFollowUp action={onAddFollowUp} />}
      </div>

      {followUps.length > 0 ? (
        <ul className="mt-4 space-y-2">
          {followUps.map((f) => (
            <li
              key={f.id}
              className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="badge">{followUpTypeLabel[f.type]}</span>
                  <span className="text-xs text-(--color-ink-faint)">
                    {fmtDateTime(f.happened_at)}
                  </span>
                  {f.visibility === 'public' && (
                    <span className="text-xs text-(--color-ink-faint)">
                      · Pública
                    </span>
                  )}
                </div>
                {(profileId === f.advisor_id || isAdvisorOwner) && (
                  <EditFollowUpButton
                    followUp={f}
                    onUpdate={buildUpdateAction(f.id)}
                  />
                )}
              </div>
              <p className="mt-2 text-sm font-medium">{f.summary}</p>
              <FollowUpDetail
                detail={f.detail}
                format={f.detail_format}
                className="mt-1 text-sm text-(--color-ink-soft)"
              />
              {f.is_reminder && f.reminder_at && (
                <p className="mt-2 text-xs text-(--color-copper)">
                  ⏰ Recordatorio: {fmtDateTime(f.reminder_at)}
                </p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-4 rounded-lg border border-dashed border-(--color-line) py-8 text-center">
          <MessageSquare
            size={24}
            className="mx-auto mb-2 text-(--color-ink-faint)"
          />
          <p className="text-sm text-(--color-ink-faint)">
            Sin contactos registrados.
          </p>
          {canWriteLead && (
            <p className="mt-1 text-xs text-(--color-ink-faint)">
              Usa el botón &ldquo;Registrar contacto&rdquo; para agregar el
              primero.
            </p>
          )}
        </div>
      )}
    </Card>
  )
}
