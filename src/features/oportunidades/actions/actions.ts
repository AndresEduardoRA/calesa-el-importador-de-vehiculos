'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { canWriteLead } from '@/features/leads/queries/lead-scope'

/**
 * Resuelve el `lead_id` real de una oportunidad para gatear con
 * `canWriteLead()`. No se puede confiar en un `leadId` mandado aparte por el
 * cliente (ninguna de estas actions lo recibe) — siempre se resuelve acá.
 */
async function getOpportunityLeadId(
  supabase: Awaited<ReturnType<typeof createClient>>,
  opportunityId: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from('opportunities')
    .select('lead_id')
    .eq('id', opportunityId)
    .single()
  if (error || !data) {
    return null
  }
  return data.lead_id
}

export async function changeOpportunityStage(
  opportunityId: string,
  toStageId: string,
  note: string | null,
) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }
  const leadId = await getOpportunityLeadId(supabase, opportunityId)
  if (leadId == null) {
    return { error: 'Oportunidad no encontrada' }
  }
  if (!(await canWriteLead(user.id, leadId))) {
    return { error: 'Sin acceso a este lead' }
  }
  const { error } = await supabase.rpc('change_opportunity_stage', {
    p_opportunity_id: opportunityId,
    p_to_stage_id: toStageId,
    ...(note ? { p_note: note } : {}),
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/leads')
  return { ok: true }
}

export async function linkVehicleToOpportunity(
  opportunityId: string,
  vehicleId: string,
) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }
  const leadId = await getOpportunityLeadId(supabase, opportunityId)
  if (leadId == null) {
    return { error: 'Oportunidad no encontrada' }
  }
  if (!(await canWriteLead(user.id, leadId))) {
    return { error: 'Sin acceso a este lead' }
  }
  const { error } = await supabase
    .from('opportunities')
    .update({ vehicle_id: vehicleId })
    .eq('id', opportunityId)
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/leads')
  return { ok: true }
}

export async function unlinkVehicleFromOpportunity(opportunityId: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }
  const leadId = await getOpportunityLeadId(supabase, opportunityId)
  if (leadId == null) {
    return { error: 'Oportunidad no encontrada' }
  }
  if (!(await canWriteLead(user.id, leadId))) {
    return { error: 'Sin acceso a este lead' }
  }
  const { error } = await supabase
    .from('opportunities')
    .update({ vehicle_id: null })
    .eq('id', opportunityId)
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/leads')
  return { ok: true }
}

export async function addOpportunityFollowUp(
  leadId: string,
  formData: FormData,
) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }
  if (!(await canWriteLead(user.id, leadId))) {
    return { error: 'Sin acceso a este lead' }
  }

  const s = (v: FormDataEntryValue | null) =>
    typeof v === 'string' ? v || null : null
  const isReminder = formData.get('is_reminder') === 'on'

  const { error } = await supabase.from('follow_ups').insert({
    lead_id: leadId,
    advisor_id: user.id,
    type: (s(formData.get('type')) ?? 'note') as never,
    visibility: 'private',
    summary: s(formData.get('summary')) ?? '',
    detail: s(formData.get('detail')),
    is_reminder: isReminder,
    reminder_at: isReminder ? s(formData.get('reminder_at')) : null,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/leads')
  return { ok: true }
}
