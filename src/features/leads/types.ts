import type { FollowUp, Opportunity, Pipeline, Quote } from '@/types/database'

/** Vista activa de `/leads` (searchParam `?vista=`). */
export type LeadsView = 'lista' | 'oportunidades'

/** Resultado estándar de las server actions de leads. */
export interface ActionResult {
  ok?: boolean
  error?: string
}

/** Seguimiento resumido para el drawer de la lista de leads (incluye los
 *  campos que necesita EditFollowUpButton para poder editarlo desde ahí). */
export type LeadFollowUpPreview = Pick<
  FollowUp,
  | 'id'
  | 'lead_id'
  | 'advisor_id'
  | 'type'
  | 'summary'
  | 'detail'
  | 'detail_format'
  | 'happened_at'
  | 'is_reminder'
  | 'reminder_at'
>

/** Cotización resumida para el drawer de la lista de leads. */
export type LeadQuotePreview = Pick<
  Quote,
  | 'id'
  | 'lead_id'
  | 'created_at'
  | 'computed_total_usd'
  | 'computed_total_bob'
  | 'kind'
  | 'status'
  | 'title'
> & {
  vehicle: { id: string; name: string; lot: string } | null
}

/** Oportunidad con su pipeline y stage embebidos (detalle de lead). */
export type OppWithPipelineStage = Opportunity & {
  pipeline: { id: string; name: string } | null
  stage: {
    id: string
    name: string
    color: string
    is_won: boolean
    is_lost: boolean
  } | null
}

export type PipelineOption = Pick<Pipeline, 'id' | 'name' | 'is_default'>
