import { LeadTypeBadge } from '@/components/ui/ui'
import { LeadOriginBadge } from '@/features/leads/components/lead-origin-badge'
import { fmtDateTime } from '@/lib/dates'
import type { LeadDetail } from '@/features/leads/queries/lead-detail'

/** Fragmento para el acordeón "Metadatos" — sin wrapper propio. */
export function LeadMeta({
  lead,
  isAdmin,
  profileId,
  profileNamesById,
}: {
  lead: LeadDetail['lead']
  isAdmin: boolean
  profileId: string
  profileNamesById: LeadDetail['profileNamesById']
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-sm">
        <span className="text-(--color-ink-soft)">Tipo</span>
        <LeadTypeBadge type={lead.type} />
      </div>

      {lead.origin && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-(--color-ink-soft)">Origen</span>
          <LeadOriginBadge
            origin={lead.origin}
            label={lead.origin_label}
            color={lead.origin_color}
            iconName={lead.origin_icon_name}
          />
        </div>
      )}

      {lead.creator_seq != null && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-(--color-ink-soft)">Número</span>
          <span className="font-mono">
            {isAdmin && lead.created_by !== profileId
              ? `${profileNamesById.get(lead.created_by) ?? '—'} #${lead.creator_seq}`
              : `#${lead.creator_seq}`}
          </span>
        </div>
      )}

      <div className="flex items-center justify-between text-sm">
        <span className="text-(--color-ink-soft)">ID</span>
        <span className="font-mono text-(--color-ink-faint)">
          {lead.id.slice(0, 8)}
        </span>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="text-(--color-ink-soft)">Creado el</span>
        <span>{fmtDateTime(lead.created_at)}</span>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="text-(--color-ink-soft)">Actualizado el</span>
        <span>{fmtDateTime(lead.updated_at)}</span>
      </div>
    </div>
  )
}
