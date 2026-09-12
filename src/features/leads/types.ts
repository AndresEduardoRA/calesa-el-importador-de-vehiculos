import type { FollowUp, Opportunity, Pipeline } from '@/types/database'

/** Vista activa de `/leads` (searchParam `?vista=`). */
export type LeadsView = 'lista' | 'oportunidades'

/** Resultado estándar de las server actions de leads. */
export interface ActionResult {
  ok?: boolean
  error?: string
  /** Solo en `addFollowUp`: lo mínimo para pintar el preview sin refetch. */
  followUp?: Pick<FollowUp, 'id' | 'summary' | 'type' | 'happened_at'>
  /** Solo en `grantLeadPortalAccess`: el código IPV-XXXXX para dictar. */
  portalCode?: string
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
