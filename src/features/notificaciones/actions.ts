'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'

export async function markRead(id: string) {
  const supabase = await createClient()
  const { error } = await supabase.rpc('mark_notification_read', {
    p_notification_id: id,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/notificaciones')
  return { ok: true }
}

export async function markAllRead() {
  const supabase = await createClient()
  const { error } = await supabase.rpc('mark_all_notifications_read')
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/notificaciones')
  return { ok: true }
}

export async function confirmWebContact(refCode: string) {
  const supabase = await createClient()
  const { error } = await supabase.rpc('confirm_web_contact', {
    p_ref_code: refCode,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/notificaciones')
  return { ok: true }
}

export async function linkWebContactToLead(refCode: string, leadId: string) {
  const supabase = await createClient()
  const { error } = await supabase.rpc('link_web_contact_to_lead', {
    p_ref_code: refCode,
    p_lead_id: leadId,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/notificaciones')
  return { ok: true }
}
