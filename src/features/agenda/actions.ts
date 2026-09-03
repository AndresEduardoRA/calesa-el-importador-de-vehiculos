'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import type { EventVisibility } from '@/types/database'
import type { ActionResult } from './types'

function s(v: FormDataEntryValue | null): string | null {
  const t = (v as string | null)?.trim()
  return t ? t : null
}

export async function createEvent(formData: FormData) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const visibility = (s(formData.get('visibility')) ??
    'private') as EventVisibility

  const { data, error } = await supabase
    .from('events')
    .insert({
      title: s(formData.get('title')) ?? '',
      description: s(formData.get('description')),
      starts_at: s(formData.get('starts_at')) ?? new Date().toISOString(),
      ends_at: s(formData.get('ends_at')),
      location: s(formData.get('location')),
      visibility,
      created_by: user.id,
    })
    .select('id')
    .single()
  if (error) {
    return { error: error.message }
  }

  if (visibility === 'selected') {
    const recipients = formData.getAll('recipients') as string[]
    if (recipients.length > 0) {
      const { error: recErr } = await supabase
        .from('event_recipients')
        .insert(
          recipients.map((advisor_id) => ({ event_id: data.id, advisor_id })),
        )
      if (recErr) {
        return { error: recErr.message }
      }
    }
  }

  revalidatePath('/agenda')
  return { ok: true }
}

export async function updateEventRecipients(
  eventId: string,
  advisorIds: string[],
) {
  const supabase = await createClient()
  const { error: delErr } = await supabase
    .from('event_recipients')
    .delete()
    .eq('event_id', eventId)
  if (delErr) {
    return { error: delErr.message }
  }

  if (advisorIds.length > 0) {
    const { error: insErr } = await supabase
      .from('event_recipients')
      .insert(
        advisorIds.map((advisor_id) => ({ event_id: eventId, advisor_id })),
      )
    if (insErr) {
      return { error: insErr.message }
    }
  }

  revalidatePath('/agenda')
  return { ok: true }
}

export async function setEventStatus(
  id: string,
  status: 'pending' | 'completed' | 'cancelled',
) {
  const supabase = await createClient()
  const { error } = await supabase
    .from('events')
    .update({ status })
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/agenda')
  return { ok: true }
}

export async function updateEvent(
  id: string,
  formData: FormData,
): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const startsAt = s(formData.get('starts_at'))
  if (!startsAt) {
    return { error: 'La fecha de inicio es obligatoria' }
  }

  const visibility = (s(formData.get('visibility')) ??
    'private') as EventVisibility

  const { error } = await supabase
    .from('events')
    .update({
      title: s(formData.get('title')) ?? '',
      description: s(formData.get('description')),
      starts_at: startsAt,
      ends_at: s(formData.get('ends_at')),
      location: s(formData.get('location')),
      visibility,
      updated_by: user.id,
    })
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }

  // Reusa updateEventRecipients (existente, intacta) — también limpia
  // destinatarios cuando la visibilidad deja de ser 'selected'.
  const recipients =
    visibility === 'selected' ? (formData.getAll('recipients') as string[]) : []
  const recRes = await updateEventRecipients(id, recipients)
  if (recRes.error) {
    return recRes
  }

  revalidatePath('/agenda')
  return { ok: true }
}

export async function deleteEvent(id: string): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  // Soft delete vía RPC SECURITY DEFINER (delete_event, 20260902040000): un
  // `.update({ deleted_at })` directo viola RLS siempre — Postgres aplica la
  // policy de SELECT ("events: leer", que exige deleted_at IS NULL) también
  // a la fila nueva de un UPDATE authenticated, sin importar el WITH CHECK
  // propio de "events: editar". Mismo patrón que delete_vehicle_document.
  const { error } = await supabase.rpc('delete_event', { p_event_id: id })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/agenda')
  return { ok: true }
}
