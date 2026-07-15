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
