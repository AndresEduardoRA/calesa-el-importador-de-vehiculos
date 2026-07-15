'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import type { EventVisibility } from '@/types/database'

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
