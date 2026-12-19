import { fmtDateTime } from '@/lib/dates'
import type { LeadDetail } from '@/features/leads/queries/lead-detail'

/** Contenido de la sección «Registro» — sin wrapper propio. */
export function LeadMeta({
  lead,
  isAdmin,
  profileId,
  creatorName,
}: {
  lead: LeadDetail['lead']
  isAdmin: boolean
  profileId: string
  creatorName: LeadDetail['creatorName']
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-sm">
        <span className="text-(--color-ink-soft)">Creado</span>
        <span>{fmtDateTime(lead.created_at)}</span>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="text-(--color-ink-soft)">Actualizado</span>
        <span>{fmtDateTime(lead.updated_at)}</span>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="text-(--color-ink-soft)">ID</span>
        <span className="font-mono text-(--color-ink-faint)">
          {lead.id.slice(0, 8)}
        </span>
      </div>

      {isAdmin && lead.created_by !== profileId && (
        <div className="flex items-center justify-between gap-4 text-sm">
          <span className="text-(--color-ink-soft)">Creado por</span>
          <span className="text-right">{creatorName ?? '—'}</span>
        </div>
      )}
    </div>
  )
}
