'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'

export async function changeOpportunityStage(
  opportunityId: string,
  toStageId: string,
  note: string | null,
) {
  const supabase = await createClient()
  const { error } = await supabase.rpc('change_opportunity_stage', {
    p_opportunity_id: opportunityId,
    p_to_stage_id: toStageId,
    ...(note ? { p_note: note } : {}),
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/oportunidades')
  return { ok: true }
}

export async function linkVehicleToOpportunity(
  opportunityId: string,
  vehicleId: string,
) {
  const supabase = await createClient()
  const { error } = await supabase
    .from('opportunities')
    .update({ vehicle_id: vehicleId })
    .eq('id', opportunityId)
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/oportunidades')
  return { ok: true }
}

export async function unlinkVehicleFromOpportunity(opportunityId: string) {
  const supabase = await createClient()
  const { error } = await supabase
    .from('opportunities')
    .update({ vehicle_id: null })
    .eq('id', opportunityId)
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/oportunidades')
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
  revalidatePath('/oportunidades')
  return { ok: true }
}
