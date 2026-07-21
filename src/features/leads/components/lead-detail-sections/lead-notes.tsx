import type { LeadDetail } from '@/features/leads/queries/lead-detail'

/** Fragmento para el acordeón "Notas" — sin wrapper propio. */
export function LeadNotes({ lead }: { lead: LeadDetail['lead'] }) {
  return <p className="text-sm text-(--color-ink-soft)">{lead.notes}</p>
}
