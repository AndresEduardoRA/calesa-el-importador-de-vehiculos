import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type {
  Opportunity,
  Pipeline,
  PipelineStage,
  PipelineTransition,
} from '@/types/database'
import type { OppForBoard } from '../types'

// El board muestra el ciclo completo: abiertas y también cerradas (ganadas /
// perdidas), que antes desaparecían al moverlas porque `change_opportunity_stage`
// les cambia el `status`. Solo se excluyen las canceladas.
const BOARD_STATUSES = ['open', 'won', 'lost']

type OppRow = Opportunity & {
  lead: {
    id: string
    full_name: string
    creator_seq: number | null
    primary_phone: string | null
    phone_visible: boolean | null
  } | null
  vehicle: { id: string; name: string } | null
}

export async function getPipelines(ownerId: string): Promise<Pipeline[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('pipelines')
    .select('*')
    .eq('owner_id', ownerId)
    .order('is_default', { ascending: false })
    .order('name')
    .returns<Pipeline[]>()
  return data ?? []
}

export async function getPipelineBoardData(
  pipelineId: string,
  /**
   * Id del asesor al que acotar las oportunidades, o `null` (admin/owner).
   * Mismo contrato que `getLeadsList`: la RLS de `opportunities` tiene el
   * mismo bypass por rol REAL, así que la perspectiva simulada no la afecta.
   */
  advisorScopeId: string | null,
): Promise<{
  stages: PipelineStage[]
  transitions: PipelineTransition[]
  opportunities: OppForBoard[]
}> {
  const supabase = await createClient()

  let oppsQuery = supabase
    .from('opportunities')
    .select(
      '*, lead:leads_safe(id, full_name, creator_seq, primary_phone, phone_visible), vehicle:vehicles(id, name)',
    )
    .eq('pipeline_id', pipelineId)
    .in('status', BOARD_STATUSES)
    .is('deleted_at', null)
  if (advisorScopeId != null) {
    oppsQuery = oppsQuery.eq('advisor_id', advisorScopeId)
  }

  const [{ data: stages }, { data: transitions }, { data: oppsRaw }] =
    await Promise.all([
      supabase
        .from('pipeline_stages')
        .select('*')
        .eq('pipeline_id', pipelineId)
        .order('sort_order')
        .returns<PipelineStage[]>(),
      supabase
        .from('pipeline_transitions')
        .select('*')
        .eq('pipeline_id', pipelineId)
        .returns<PipelineTransition[]>(),
      oppsQuery
        .order('last_activity_at', { ascending: false, nullsFirst: false })
        .returns<OppRow[]>(),
    ])

  const opportunities: OppForBoard[] = (oppsRaw ?? []).map((opp) => ({
    ...opp,
    leadName: opp.lead?.full_name ?? 'Lead desconocido',
    leadId: opp.lead?.id ?? opp.lead_id,
    leadSeq: opp.lead?.creator_seq ?? null,
    // `leads_safe` ya oculta el teléfono según permisos; `phone_visible` indica
    // si el valor que llega es el real o está enmascarado.
    leadPhone: opp.lead?.phone_visible
      ? (opp.lead.primary_phone ?? null)
      : null,
    vehicleName: opp.vehicle?.name ?? null,
    vehicleId: opp.vehicle?.id ?? null,
  }))

  return {
    stages: stages ?? [],
    transitions: transitions ?? [],
    opportunities,
  }
}
