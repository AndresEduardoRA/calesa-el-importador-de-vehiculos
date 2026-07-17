import type { Opportunity, Pipeline } from '@/types/database'

/** Resultado estándar de las server actions de leads. */
export type ActionResult = { ok?: boolean; error?: string }

/** Seguimiento resumido para el drawer de la lista de leads. */
export type LeadFollowUpPreview = {
  id: string
  lead_id: string
  type: string
  summary: string
  happened_at: string
}

/** Cotización resumida para el drawer de la lista de leads. */
export type LeadQuotePreview = {
  id: string
  lead_id: string
  created_at: string
  computed_total_usd: number | null
  computed_total_bob: number | null
  kind: string
  status: string
  title: string | null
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
