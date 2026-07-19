import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type {
  Opportunity,
  Pipeline,
  PipelineStage,
  PipelineTransition,
} from '@/types/database'
import type { OppForBoard, LastFollowUp } from '../types'

type OppRow = Opportunity & {
  lead: { id: string; full_name: string } | null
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
  status: string,
): Promise<{
  stages: PipelineStage[]
  transitions: PipelineTransition[]
  opportunities: OppForBoard[]
  lastFollowUpByLead: Map<string, LastFollowUp>
}> {
  const supabase = await createClient()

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
      supabase
        .from('opportunities')
        .select('*, lead:leads_safe(id, full_name), vehicle:vehicles(id, name)')
        .eq('pipeline_id', pipelineId)
        .eq('status', status)
        .is('deleted_at', null)
        .order('last_activity_at', { ascending: false, nullsFirst: false })
        .returns<OppRow[]>(),
    ])

  const opportunities: OppForBoard[] = (oppsRaw ?? []).map((opp) => ({
    ...opp,
    leadName: opp.lead?.full_name ?? 'Lead desconocido',
    leadId: opp.lead?.id ?? opp.lead_id,
    vehicleName: opp.vehicle?.name ?? null,
    vehicleId: opp.vehicle?.id ?? null,
  }))

  // Fetch the latest follow-up per lead for cards in this board
  const uniqueLeadIds = [
    ...new Set(opportunities.map((o) => o.lead_id).filter(Boolean)),
  ]
  const lastFollowUpByLead: Map<string, LastFollowUp> = new Map()
  if (uniqueLeadIds.length > 0) {
    const { data: fuRows } = await supabase
      .from('follow_ups')
      .select(
        'id, lead_id, type, summary, happened_at, is_reminder, reminder_at',
      )
      .in('lead_id', uniqueLeadIds)
      .is('deleted_at', null)
      .order('happened_at', { ascending: false })
      .returns<LastFollowUp[]>()
    for (const f of fuRows ?? []) {
      if (!lastFollowUpByLead.has(f.lead_id)) {
        lastFollowUpByLead.set(f.lead_id, f)
      }
    }
  }

  return {
    stages: stages ?? [],
    transitions: transitions ?? [],
    opportunities,
    lastFollowUpByLead,
  }
}
