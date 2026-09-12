'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { isRichTextEmpty } from '@/lib/rich-text'
import { sanitizeRichText } from '@/lib/rich-text.server'
import { escapeLikePattern } from '@/lib/search-pattern'
import type {
  FollowUpDetailFormat,
  LeadSafe,
  LeadTag,
  LeadType,
} from '@/types/database'
import { getLeadsList } from '@/features/leads/queries/leads-list'
import {
  canWriteLead,
  getLeadsListScope,
} from '@/features/leads/queries/lead-scope'
import type { FilterSearchParams } from '@/lib/filter-params'
import type { ActionResult } from '@/features/leads/types'

function s(v: FormDataEntryValue | null): string | null {
  const t = (v as string | null)?.trim()
  return t ? t : null
}
/**
 * Normaliza el detalle de un seguimiento. Los modales mandan
 * `detail_format = 'html'` desde el editor rico; cualquier otro writer (o un
 * cliente viejo) cae en la rama de texto plano y guarda `'text'`.
 *
 * La sanitización se hace **acá**, en el servidor: el HTML que llega del
 * browser no es de fiar.
 */
function followUpDetail(formData: FormData): {
  detail: string | null
  detail_format: FollowUpDetailFormat
} {
  const raw = s(formData.get('detail'))
  if (raw == null) {
    return { detail: null, detail_format: 'text' }
  }
  if (formData.get('detail_format') !== 'html') {
    return { detail: raw, detail_format: 'text' }
  }
  const clean = sanitizeRichText(raw)
  return isRichTextEmpty(clean)
    ? { detail: null, detail_format: 'text' }
    : { detail: clean, detail_format: 'html' }
}

function n(v: FormDataEntryValue | null): number | null {
  const t = s(v)
  if (t == null) {
    return null
  }
  const num = Number(t)
  return Number.isFinite(num) ? num : null
}

interface AuxPhoneInput {
  id?: string
  phone: string
  label: string | null
}

/**
 * Respuesta de `create_lead` / `update_lead_phone` ante un teléfono duplicado.
 *
 * `existing_lead` y los datos de contacto del creador **sólo vienen cuando el
 * llamante ya tiene acceso a ese lead** (o es admin/owner): desde la migración
 * `20260828030000`, el RPC acota el payload con `can_access_lead()` para no ser
 * un oráculo teléfono → identidad. Para un lead ajeno llega únicamente el
 * `message` y el nombre del asesor a cargo.
 */
type CreateLeadRPCResponse =
  | { success: true; lead: { id: string } }
  | {
      success: false
      error: 'duplicate_lead'
      message: string
      existing_lead?: { id: string; full_name: string; type: string }
      creator: {
        id?: string
        full_name: string
        phone?: string | null
        email?: string | null
      }
    }

export interface DuplicateLeadInfo {
  message: string
  creator: { full_name: string; phone: string | null; email: string | null }
}

/**
 * Resultado de `check_lead_phone`. Ver `CreateLeadRPCResponse`: `existing_lead`
 * llega sólo si `is_mine`, y sin él no hay lead que abrir.
 */
export interface CheckLeadPhoneResult {
  available: boolean
  reason?: 'duplicate' | 'empty'
  existing_lead?: { id: string; full_name: string; type: string }
  creator?: { full_name: string }
  is_mine?: boolean
  reclaimable?: boolean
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
): Promise<
  | { error: string }
  | { duplicate: DuplicateLeadInfo }
  | { ok: true; id: string }
> {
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
          phone: result.creator.phone ?? null,
          email: result.creator.email ?? null,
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
  return { ok: true, id: leadId }
}

export async function updateLead(id: string, formData: FormData) {
  const supabase = await createClient()

  const origin = s(formData.get('origin')) || null
  if (origin) {
    // Defensa en profundidad: la FK sola solo atraparía "no existe", no
    // "existe pero está archivado" (un origen archivado sigue siendo una fila
    // válida para la FK). Sin este chequeo, reasignar a mano un origen que se
    // archivó mientras el formulario estaba abierto se colaría en silencio.
    const { data: currentLead } = await supabase
      .from('leads')
      .select('origin')
      .eq('id', id)
      .maybeSingle()
    if (currentLead?.origin !== origin) {
      const { data: originRow } = await supabase
        .from('lead_origins')
        .select('is_active')
        .eq('key', origin)
        .maybeSingle()
      if (originRow && !originRow.is_active) {
        return {
          error:
            'Ese origen está archivado y no se puede asignar. Reactivalo o elegí otro.',
        }
      }
    }
  }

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
      origin,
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
    const phoneResult = data as unknown as
      { success: true } | ({ success: false } & DuplicateLeadInfo)
    if (!phoneResult?.success) {
      return { duplicate: phoneResult as DuplicateLeadInfo }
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

export async function addFollowUp(
  leadId: string,
  formData: FormData,
): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const isReminder = formData.get('is_reminder') === 'on'
  const { detail, detail_format } = followUpDetail(formData)
  const { data, error } = await supabase
    .from('follow_ups')
    .insert({
      lead_id: leadId,
      advisor_id: user.id,
      type: (s(formData.get('type')) ?? 'note') as never,
      visibility: (s(formData.get('visibility')) ?? 'private') as never,
      summary: s(formData.get('summary')) ?? '',
      detail,
      detail_format,
      is_reminder: isReminder,
      reminder_at: isReminder ? s(formData.get('reminder_at')) : null,
    })
    .select('id, summary, type, happened_at')
    .single()
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/leads/${leadId}`)
  return { ok: true, ...(data ? { followUp: data } : {}) }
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

/**
 * Reclama un lead dormido por teléfono, desde el formulario de alta: el
 * llamante escribió un número que ya pertenece a un lead ajeno inactivo
 * (`checkLeadPhone` lo marcó `reclaimable`). Resuelve el lead del lado del
 * servidor — no recibe ni devuelve un id a propósito, ver `claim_lead_by_phone()`
 * — y delega toda la regla (creador, acceso vigente, dormancia, techo de
 * 5/24h, auditoría, notificación) en `acquire_inactive_lead()`.
 *
 * Para navegar al lead tras reclamar, quien llama vuelve a invocar
 * `checkLeadPhone(phone)`: reclamado el lead, esa misma consulta cae en la
 * rama `is_mine` y trae `existing_lead.id`.
 */
export async function claimLeadByPhone(
  phone: string,
): Promise<{ error: string } | { ok: true }> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('claim_lead_by_phone', {
    p_phone: phone,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/leads')
  return { ok: true }
}

export async function createOpportunity(
  leadId: string,
  vehicleId: string | null,
  title: string | null,
  notes: string | null,
  pipelineId?: string | null,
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
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }
  // No se gatea con el `leadId` del parámetro: viaja independiente de
  // `opportunityId` y confiar en él dejaría pasar un `leadId` propio junto a
  // un `opportunityId` ajeno. Se resuelve el lead real de la oportunidad.
  const { data: opp, error: oppError } = await supabase
    .from('opportunities')
    .select('lead_id')
    .eq('id', opportunityId)
    .single()
  if (oppError || !opp) {
    return { error: 'Oportunidad no encontrada' }
  }
  if (!(await canWriteLead(user.id, opp.lead_id))) {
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
  revalidatePath(`/leads/${leadId}`)
  revalidatePath('/leads')
  return { ok: true }
}

export async function updateFollowUp(
  leadId: string,
  followUpId: string,
  formData: FormData,
) {
  const supabase = await createClient()
  const isReminder = formData.get('is_reminder') === 'on'
  const { detail, detail_format } = followUpDetail(formData)
  const { error } = await supabase
    .from('follow_ups')
    .update({
      type: (s(formData.get('type')) ?? 'note') as never,
      summary: s(formData.get('summary')) ?? '',
      detail,
      detail_format,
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
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }
  // `transfer_lead_ownership()` todavía deja pasar al rol `owner` del
  // sistema aunque no sea dueño del lead (ver docs/DECISIONES.md,
  // 2026-09-06) — este gate es la única defensa real para el flujo de la
  // app.
  if (!(await canWriteLead(user.id, leadId))) {
    return { error: 'Sin acceso a este lead' }
  }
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

/**
 * Da o resetea el acceso al portal del cliente. La RPC hace upsert: si el
 * lead ya tiene fila, conserva el `access_code` y solo reemplaza la clave +
 * `must_change_password = true`. `grant_lead_portal_access()` ya exige ser
 * asesor vigente del lead o admin/owner (`errcode 42501` si no) — este gate
 * de app es el mismo que usa `transferLeadOwnership`, no una reimplementación
 * distinta del mismo chequeo.
 */
export async function grantLeadPortalAccess(
  leadId: string,
  password: string,
): Promise<ActionResult> {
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
  const { data, error } = await supabase.rpc('grant_lead_portal_access', {
    p_lead_id: leadId,
    p_password: password,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/leads/${leadId}`)
  return { ok: true, portalCode: data }
}

/** Revoca el acceso al portal. No borra la fila: conserva el código e historial. */
export async function revokeLeadPortalAccess(
  leadId: string,
): Promise<ActionResult> {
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
  const { error } = await supabase.rpc('revoke_lead_portal_access', {
    p_lead_id: leadId,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/leads/${leadId}`)
  return { ok: true }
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
    q = q.ilike('full_name', `%${escapeLikePattern(query.trim())}%`)
  }
  const { data, error } = await q
  if (error) {
    return { leads: [], hasMore: false }
  }
  const leads = (data ?? []).filter(
    (l): l is Pick<LeadSafe, 'id' | 'full_name'> =>
      l.id != null && l.full_name != null,
  )
  return { leads, hasMore: leads.length === LEAD_PAGE }
}

// ── Favoritos ───────────────────────────────────────────────────────────────

/**
 * Marca/desmarca el lead como favorito del usuario actual.
 *
 * El RPC hace el toggle en un solo viaje y devuelve el estado resultante, así
 * que el cliente no tiene que leer antes de escribir.
 *
 * **Solo se revalida el detalle, nunca `/leads`.** `LeadsListClient` resetea su
 * acumulador en cuanto cambia la identidad de `initialLeads`, así que
 * revalidar el listado tiraría todos los lotes cargados y la posición de
 * scroll por un cambio que la card ni siquiera muestra. La estrella es
 * optimista y se basta sola; por lo mismo, quien la use no debe llamar a
 * `router.refresh()`.
 */
export async function toggleLeadFavorite(
  leadId: string,
): Promise<{ ok?: boolean; error?: string; favorited?: boolean }> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('toggle_lead_favorite', {
    p_lead_id: leadId,
  })
  if (error) {
    return { error: error.message }
  }
  const row = (Array.isArray(data) ? data[0] : data) as {
    favorited: boolean
  } | null
  revalidatePath(`/leads/${leadId}`)
  return { ok: true, favorited: row?.favorited ?? false }
}

// ── Tachado ─────────────────────────────────────────────────────────────────

/**
 * Tacha/destacha el lead para el usuario actual. Privado, exactamente como
 * `toggleLeadFavorite` — ver esa nota para el motivo de no revalidar `/leads`.
 */
export async function toggleLeadStrikethrough(
  leadId: string,
): Promise<{ ok?: boolean; error?: string; struck?: boolean }> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('toggle_lead_strikethrough', {
    p_lead_id: leadId,
  })
  if (error) {
    return { error: error.message }
  }
  const row = (Array.isArray(data) ? data[0] : data) as {
    struck: boolean
  } | null
  revalidatePath(`/leads/${leadId}`)
  return { ok: true, struck: row?.struck ?? false }
}

// ── Etapa ─────────────────────────────────────────────────────────────────

/**
 * Cambia la etapa (`type`) del lead. Simple, como `updateLead()`: sin RPC ni
 * orden de funnel forzado entre `lead`/`prospect`/`client`.
 *
 * **Solo revalida el detalle, nunca `/leads`** — mismo motivo que
 * `toggleLeadFavorite`/`toggleLeadStrikethrough`: `LeadsListClient` resetea
 * su acumulador en cuanto cambia la identidad de `initialLeads`, así que
 * revalidar el listado tiraría todos los lotes cargados y la posición de
 * scroll por un cambio que quien llama ya refleja localmente vía
 * `patchLead`.
 */
export async function updateLeadType(
  leadId: string,
  type: LeadType,
): Promise<{ ok?: boolean; error?: string }> {
  const supabase = await createClient()
  const { error } = await supabase
    .from('leads')
    .update({ type })
    .eq('id', leadId)
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/leads/${leadId}`)
  return { ok: true }
}

// ── Lotes del listado de /leads (carga progresiva) ──────────────────────────

/**
 * Un lote del listado. Los mapas viajan como arrays de entradas: es lo que el
 * cliente necesita para fusionarlos con lo ya acumulado, y no depende de cómo
 * se serialice un `Map` en el payload de una server action.
 */
export interface LeadsBatch {
  leads: LeadSafe[]
  oppCounts: [string, number][]
  lastQuoteAmounts: [string, number][]
  creatorNames: [string, string][]
  tagsByLead: [string, LeadTag[]][]
  total: number
  hasMore: boolean
}

/**
 * Trae el lote `page` del listado, para el scroll infinito de `LeadsListClient`.
 *
 * Es una lectura, no una mutación, pero va como server action y no como
 * `*.client.ts` a propósito: el ámbito (`isAdmin`/`advisorScopeId`) lo deriva
 * `getLeadsListScope()` de la cookie de perspectiva, que solo existe en el
 * servidor. Una variante de browser tendría que aceptar el ámbito del cliente
 * y la perspectiva simulada de asesor dejaría de acotar.
 *
 * `searchParams` sí llega del cliente, pero es el mismo input no confiable que
 * la URL y lo normaliza `parseLeadFilters` igual que en el primer lote.
 */
export async function loadMoreLeads(
  searchParams: FilterSearchParams,
  page: number,
): Promise<LeadsBatch> {
  const { isAdmin, advisorScopeId } = await getLeadsListScope(searchParams)
  const result = await getLeadsList({
    searchParams,
    page,
    isAdmin,
    advisorScopeId,
  })
  return {
    leads: result.leads,
    oppCounts: [...result.oppCountMap],
    lastQuoteAmounts: [...result.latestQuoteAmountMap],
    creatorNames: [...result.creatorNames],
    tagsByLead: [...result.tagsByLead],
    total: result.total,
    hasMore: result.hasMore,
  }
}

/** Un salto: mismo shape que `LeadsBatch`, más la página realmente cubierta. */
export interface LeadsJumpBatch extends LeadsBatch {
  /**
   * Última página cubierta por el salto — puede ser menor a la pedida si se
   * capó (`LEADS_LIST_MAX_JUMP_PAGES`). El listado sigue desde acá con
   * `loadMoreLeads` para la paginación incremental normal.
   */
  page: number
}

/**
 * Trae de una sola consulta todos los leads desde la página 1 hasta `page`,
 * siempre frescos de la base. Lo usa `LeadsListClient` para restaurar de un
 * salto la posición guardada al volver de "Ver página completa" — evita las
 * N llamadas secuenciales que costaría llegar ahí con `loadMoreLeads` en un
 * loop. Mismo motivo que `loadMoreLeads` para ir como server action y no
 * `*.client.ts`: el ámbito sale de `getLeadsListScope()`, que depende de la
 * cookie de perspectiva, solo disponible en el servidor.
 */
export async function loadLeadsUpToPage(
  searchParams: FilterSearchParams,
  page: number,
): Promise<LeadsJumpBatch> {
  const { isAdmin, advisorScopeId } = await getLeadsListScope(searchParams)
  const result = await getLeadsList({
    searchParams,
    page: 1,
    toPage: page,
    isAdmin,
    advisorScopeId,
  })
  return {
    leads: result.leads,
    oppCounts: [...result.oppCountMap],
    lastQuoteAmounts: [...result.latestQuoteAmountMap],
    creatorNames: [...result.creatorNames],
    tagsByLead: [...result.tagsByLead],
    total: result.total,
    hasMore: result.hasMore,
    page: result.page,
  }
}
