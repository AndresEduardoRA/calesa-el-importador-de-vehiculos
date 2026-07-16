'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import type { LeadPhones, LeadSafe } from '@/types/database'

function s(v: FormDataEntryValue | null): string | null {
  const t = (v as string | null)?.trim()
  return t ? t : null
}
function n(v: FormDataEntryValue | null): number | null {
  const t = s(v)
  if (t == null) {
    return null
  }
  const num = Number(t)
  return Number.isFinite(num) ? num : null
}

type AuxPhoneInput = { id?: string; phone: string; label: string | null }

type CreateLeadRPCResponse =
  | { success: true; lead: { id: string } }
  | {
      success: false
      error: 'duplicate_lead'
      message: string
      existing_lead: { id: string; full_name: string; type: string }
      creator: {
        id: string
        full_name: string
        phone: string | null
        email: string
      }
    }

export type DuplicateLeadInfo = {
  message: string
  creator: { full_name: string; phone: string | null; email: string }
}

export type CheckLeadPhoneResult = {
  available: boolean
  reason?: 'duplicate'
  existing_lead?: { id: string; full_name: string; type: string }
  creator?: { full_name: string }
  is_mine?: boolean
}

export async function checkLeadPhone(
  phone: string,
): Promise<CheckLeadPhoneResult | { error: string }> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('check_lead_phone', {
    p_phone: phone,
  })
  if (error) {
    return { error: error.message }
  }
  return data as unknown as CheckLeadPhoneResult
}

async function syncAuxPhones(
  supabase: Awaited<ReturnType<typeof createClient>>,
  leadId: string,
  phones: AuxPhoneInput[],
) {
  const { data: existing } = await supabase
    .from('lead_phones')
    .select('id')
    .eq('lead_id', leadId)

  const keepIds = new Set(phones.filter((p) => p.id).map((p) => p.id as string))
  const toDelete = (existing ?? [])
    .filter((p) => !keepIds.has(p.id))
    .map((p) => p.id)

  if (toDelete.length > 0) {
    await supabase.from('lead_phones').delete().in('id', toDelete)
  }

  const toInsert = phones
    .filter((p) => !p.id && p.phone)
    .map((p) => ({ lead_id: leadId, phone: p.phone, label: p.label }))

  if (toInsert.length > 0) {
    await supabase.from('lead_phones').insert(toInsert)
  }
}

export async function createLead(
  formData: FormData,
): Promise<{ error: string } | { duplicate: DuplicateLeadInfo } | void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    redirect('/auth/login')
  }

  const addr = s(formData.get('address'))
  const age = n(formData.get('age'))
  const notes = s(formData.get('notes'))

  const city = s(formData.get('city'))
  const country = s(formData.get('country')) ?? 'Bolivia'
  const gender = s(formData.get('gender'))
  const origin = s(formData.get('origin'))

  const { data: rpcData, error: rpcError } = await supabase.rpc('create_lead', {
    p_full_name: s(formData.get('full_name')) ?? '',
    p_primary_phone: s(formData.get('primary_phone')) ?? '',
    p_type: (s(formData.get('type')) ?? 'prospect') as 'prospect' | 'client',
    ...(addr !== null ? { p_address: addr } : {}),
    ...(age !== null ? { p_age: age } : {}),
    ...(notes !== null ? { p_notes: notes } : {}),
    ...(city !== null ? { p_city: city } : {}),
    p_country: country,
    ...(gender !== null ? { p_gender: gender } : {}),
    ...(origin !== null ? { p_origin: origin } : {}),
  })

  if (rpcError) {
    return { error: rpcError.message }
  }

  const result = rpcData as unknown as CreateLeadRPCResponse

  if (!result.success) {
    return {
      duplicate: {
        message: result.message,
        creator: {
          full_name: result.creator.full_name,
          phone: result.creator.phone,
          email: result.creator.email,
        },
      },
    }
  }

  const leadId = result.lead.id

  const phonesJson = s(formData.get('phones_json'))
  if (phonesJson) {
    const phones = JSON.parse(phonesJson) as AuxPhoneInput[]
    const toInsert = phones
      .filter((p) => p.phone)
      .map((p) => ({ lead_id: leadId, phone: p.phone, label: p.label }))
    if (toInsert.length > 0) {
      await supabase.from('lead_phones').insert(toInsert)
    }
  }

  revalidatePath('/leads')
  redirect(`/leads/${leadId}`)
}

export async function updateLead(id: string, formData: FormData) {
  const supabase = await createClient()

  // 1. Actualizar campos normales (sin primary_phone)
  const { error } = await supabase
    .from('leads')
    .update({
      full_name: s(formData.get('full_name')) ?? '',
      type: (s(formData.get('type')) ?? 'prospect') as never,
      address: s(formData.get('address')),
      age: n(formData.get('age')),
      notes: s(formData.get('notes')),
      city: s(formData.get('city')),
      country: s(formData.get('country')) ?? 'Bolivia',
      gender: (s(formData.get('gender')) || null) as never,
      origin: (s(formData.get('origin')) || null) as never,
    })
    .eq('id', id)

  if (error) {
    return { error: error.message }
  }

  // 2. Teléfono principal vía RPC (valida duplicados y permisos en DB)
  const primaryPhone = s(formData.get('primary_phone'))
  if (primaryPhone !== null) {
    const { data, error: phoneErr } = await supabase.rpc('update_lead_phone', {
      p_lead_id: id,
      p_new_phone: primaryPhone,
    })

    if (phoneErr) {
      return { error: phoneErr.message }
    }
    // notify_duplicate_lead_attempt devuelve el mismo shape que DuplicateLeadInfo
    if (!data?.success) {
      return { duplicate: data as DuplicateLeadInfo }
    }
  }

  // 3. Teléfonos auxiliares
  const phonesJson = s(formData.get('phones_json'))
  if (phonesJson) {
    await syncAuxPhones(supabase, id, JSON.parse(phonesJson) as AuxPhoneInput[])
  }

  revalidatePath(`/leads/${id}`)
  return { ok: true }
}

export async function addFollowUp(leadId: string, formData: FormData) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const isReminder = formData.get('is_reminder') === 'on'
  const { error } = await supabase.from('follow_ups').insert({
    lead_id: leadId,
    advisor_id: user.id,
    type: (s(formData.get('type')) ?? 'note') as never,
    visibility: (s(formData.get('visibility')) ?? 'private') as never,
    summary: s(formData.get('summary')) ?? '',
    detail: s(formData.get('detail')),
    is_reminder: isReminder,
    reminder_at: isReminder ? s(formData.get('reminder_at')) : null,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/leads/${leadId}`)
  return { ok: true }
}

export async function addLeadPhone(leadId: string, formData: FormData) {
  const supabase = await createClient()
  const { error } = await supabase.from('lead_phones').insert({
    lead_id: leadId,
    phone: s(formData.get('phone')) ?? '',
    label: s(formData.get('label')),
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/leads/${leadId}`)
  return { ok: true }
}

export async function shareLead(leadId: string, advisorId: string) {
  const supabase = await createClient()
  const { error } = await supabase.rpc('share_lead', {
    p_lead_id: leadId,
    p_advisor_id: advisorId,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/leads/${leadId}`)
  return { ok: true }
}

export async function unshareLead(leadId: string, advisorId: string) {
  const supabase = await createClient()
  const { error } = await supabase.rpc('unshare_lead', {
    p_lead_id: leadId,
    p_advisor_id: advisorId,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/leads/${leadId}`)
  return { ok: true }
}

export async function acquireInactiveLead(leadId: string) {
  const supabase = await createClient()
  const { error } = await supabase.rpc('acquire_inactive_lead', {
    p_lead_id: leadId,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/leads/${leadId}`)
  return { ok: true }
}

export async function rotatePortalPassword(leadId: string) {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('rotate_lead_portal_password', {
    p_lead_id: leadId,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/leads/${leadId}`)
  return { ok: true, password: data as unknown as string }
}

/** Returns primary phone + auxiliaries for a lead the caller has access to. */
export async function getLeadPhones(leadId: string) {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_lead_phones', {
    p_lead_id: leadId,
  })
  if (error) {
    return { error: error.message }
  }
  return { ok: true, data: data as LeadPhones }
}

export async function createOpportunity(
  leadId: string,
  vehicleId: string | null,
  title: string | null,
  notes: string | null,
  pipelineId?: string | null,
) {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('create_opportunity', {
    p_lead_id: leadId,
    ...(vehicleId ? { p_vehicle_id: vehicleId } : {}),
    ...(title ? { p_title: title } : {}),
    ...(notes ? { p_notes: notes } : {}),
    ...(pipelineId ? { p_pipeline_id: pipelineId } : {}),
  })
  if (error) {
    return { error: error.message }
  }

  // Auto-register vehicle of interest for the lead
  if (vehicleId) {
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (user) {
      await supabase.from('vehicle_interests').upsert(
        {
          vehicle_id: vehicleId,
          lead_id: leadId,
          advisor_id: user.id,
          is_active: true,
        },
        { onConflict: 'vehicle_id,lead_id' },
      )
    }
  }

  revalidatePath(`/leads/${leadId}`)
  return { ok: true, id: data as string }
}

export async function changeOpportunityState(
  leadId: string,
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
  revalidatePath(`/leads/${leadId}`)
  revalidatePath('/oportunidades')
  return { ok: true }
}

export async function updateFollowUp(
  leadId: string,
  followUpId: string,
  formData: FormData,
) {
  const supabase = await createClient()
  const isReminder = formData.get('is_reminder') === 'on'
  const { error } = await supabase
    .from('follow_ups')
    .update({
      type: (s(formData.get('type')) ?? 'note') as never,
      summary: s(formData.get('summary')) ?? '',
      detail: s(formData.get('detail')),
      is_reminder: isReminder,
      reminder_at: isReminder ? s(formData.get('reminder_at')) : null,
    })
    .eq('id', followUpId)
    .eq('lead_id', leadId)
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/leads/${leadId}`)
  return { ok: true }
}

export async function deleteOpportunity(leadId: string, opportunityId: string) {
  const supabase = await createClient()
  const { error } = await supabase
    .from('opportunities')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', opportunityId)
    .eq('lead_id', leadId)
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/leads/${leadId}`)
  revalidatePath('/oportunidades')
  return { ok: true }
}

export async function addVehicleInterest(
  leadId: string,
  vehicleId: string,
  note?: string | null,
) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }
  const { error } = await supabase.from('vehicle_interests').upsert(
    {
      vehicle_id: vehicleId,
      lead_id: leadId,
      advisor_id: user.id,
      is_active: true,
      note: note ?? null,
    },
    { onConflict: 'vehicle_id,lead_id' },
  )
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/leads/${leadId}`)
  return { ok: true }
}

export async function removeVehicleInterest(leadId: string, vehicleId: string) {
  const supabase = await createClient()
  const { error } = await supabase
    .from('vehicle_interests')
    .update({ is_active: false })
    .eq('vehicle_id', vehicleId)
    .eq('lead_id', leadId)
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/leads/${leadId}`)
  return { ok: true }
}

export async function getMyLeadTags() {
  const supabase = await createClient()
  const { data } = await supabase.from('lead_tags').select('*').order('name')
  return data ?? []
}

export async function getLeadTagAssignments(leadId: string) {
  const supabase = await createClient()
  const { data } = await supabase
    .from('lead_tag_assignments')
    .select('tag_id')
    .eq('lead_id', leadId)
  return (data ?? []).map((r) => r.tag_id)
}

export async function assignTagToLead(
  leadId: string,
  tagId: string,
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient()
  const { error } = await supabase
    .from('lead_tag_assignments')
    .insert({ lead_id: leadId, tag_id: tagId })
  if (error && error.code !== '23505') {
    return { ok: false, error: error.message }
  }
  revalidatePath(`/leads/${leadId}`)
  return { ok: true }
}

export async function unassignTagFromLead(
  leadId: string,
  tagId: string,
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient()
  const { error } = await supabase
    .from('lead_tag_assignments')
    .delete()
    .eq('lead_id', leadId)
    .eq('tag_id', tagId)
  if (error) {
    return { ok: false, error: error.message }
  }
  revalidatePath(`/leads/${leadId}`)
  return { ok: true }
}

export async function transferLeadOwnership(
  leadId: string,
  toAdvisorId: string,
) {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('transfer_lead_ownership', {
    p_lead_id: leadId,
    p_to_advisor_id: toAdvisorId,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/leads/${leadId}`)
  return { ok: true, data: data as Record<string, unknown> }
}

export async function reportQuote(quoteId: string, reason: string | null) {
  const supabase = await createClient()
  const { error } = await supabase.rpc('report_quote', {
    p_quote_id: quoteId,
    ...(reason ? { p_reason: reason } : {}),
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/cotizaciones')
  return { ok: true }
}

// ── Search leads (usado por el combobox de leads del cotizador) ─────────────

const LEAD_PAGE = 30

export async function searchLeads(
  query: string,
  offset = 0,
): Promise<{ leads: Pick<LeadSafe, 'id' | 'full_name'>[]; hasMore: boolean }> {
  const supabase = await createClient()
  let q = supabase
    .from('leads_safe')
    .select('id, full_name')
    .order('full_name')
    .range(offset, offset + LEAD_PAGE - 1)
  if (query.trim()) {
    q = q.ilike('full_name', `%${query.trim()}%`)
  }
  const { data, error } = await q
  if (error) {
    return { leads: [], hasMore: false }
  }
  const leads = data ?? []
  return { leads, hasMore: leads.length === LEAD_PAGE }
}
