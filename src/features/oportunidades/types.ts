import type { FollowUp, Opportunity } from '@/types/database'

export type LastFollowUp = Pick<
  FollowUp,
  | 'id'
  | 'lead_id'
  | 'type'
  | 'summary'
  | 'happened_at'
  | 'is_reminder'
  | 'reminder_at'
>

export type OppForBoard = Opportunity & {
  leadName: string
  leadId: string
  vehicleName: string | null
  vehicleId: string | null
}
