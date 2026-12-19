import type { LeadDetail } from '@/features/leads/queries/lead-detail'

/** Las notas enteras, con sus saltos de línea. */
export function LeadNotes({ lead }: { lead: LeadDetail['lead'] }) {
  return (
    <p className="text-sm break-words whitespace-pre-wrap text-(--color-ink-soft)">
      {lead.notes}
    </p>
  )
}
