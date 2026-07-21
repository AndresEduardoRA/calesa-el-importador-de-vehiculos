import { GENDER_LABEL } from '@/features/leads/lib/gender-label'
import type { LeadDetail } from '@/features/leads/queries/lead-detail'

/** Fragmento para el acordeón "Datos personales" — sin wrapper propio. */
export function LeadPersonalData({ lead }: { lead: LeadDetail['lead'] }) {
  return (
    <div className="space-y-2">
      {lead.age && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-(--color-ink-soft)">Edad</span>
          <span>{lead.age}</span>
        </div>
      )}
      {lead.gender && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-(--color-ink-soft)">Género</span>
          <span>{GENDER_LABEL[lead.gender] ?? lead.gender}</span>
        </div>
      )}
      {(lead.city || lead.country) && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-(--color-ink-soft)">Ubicación</span>
          <span>{[lead.city, lead.country].filter(Boolean).join(', ')}</span>
        </div>
      )}
      {lead.address && (
        <div className="flex items-start justify-between gap-4 text-sm">
          <span className="text-(--color-ink-soft) shrink-0">Dirección</span>
          <span className="text-right">{lead.address}</span>
        </div>
      )}
    </div>
  )
}
