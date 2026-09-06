import type { FollowUpType, Opportunity } from '@/types/database'

export type OppForBoard = Opportunity & {
  leadName: string
  leadId: string
  /** `creator_seq` del lead: el "número" que lo identifica para el asesor. */
  leadSeq: number | null
  /** Teléfono solo si `leads_safe` lo expone para este usuario; si no, `null`. */
  leadPhone: string | null
  isStruckByMe: boolean
  isFavoriteByMe: boolean
  lastFollowUpAt: string | null
  lastFollowUpSummary: string | null
  lastFollowUpType: FollowUpType | null
  vehicleName: string | null
  vehicleId: string | null
  /** Mismo predicado que `can_write_lead()` — gatea el drag&drop del board. */
  canWriteLead: boolean
}
