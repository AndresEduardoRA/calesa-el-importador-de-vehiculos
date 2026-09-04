'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getCurrentProfile } from '@/features/auth/lib/auth'
import type { CreateChatEventInput, CreateChatEventResult } from '../types'

const BLOCKED_MESSAGE = 'Tu cuenta está bloqueada. Contacta al administrador.'

/**
 * Envuelve `create_chat_event` (20260904060000) — no reimplementa los
 * hasta 3 INSERT (`events`, `event_recipients` si corresponde,
 * `chat_messages`). La RPC recalcula `visibility` por su cuenta a partir de
 * datos reales del servidor; acá no se le manda ningún valor precalculado.
 */
export async function createChatEvent(
  input: CreateChatEventInput,
): Promise<CreateChatEventResult> {
  const profile = await getCurrentProfile()
  if (!profile) {
    return { error: 'No autenticado' }
  }
  if (profile.is_blocked) {
    return { error: BLOCKED_MESSAGE }
  }

  const title = input.title.trim()
  if (!title) {
    return { error: 'El evento necesita un título.' }
  }
  if (!input.startsAt) {
    return { error: 'La fecha de inicio es obligatoria.' }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('create_chat_event', {
    p_conversation_id: input.conversationId,
    p_title: title,
    // Los args generados dicen `string` (sin nullability), pero las
    // columnas son nullable en runtime.
    p_description: (input.description ?? null) as string,
    p_starts_at: input.startsAt,
    p_ends_at: (input.endsAt ?? null) as string,
    p_location: (input.location ?? null) as string,
    p_selected_member_ids: input.selectedMemberIds,
  })

  if (error) {
    return { error: error.message }
  }

  revalidatePath('/chat')
  revalidatePath('/agenda')
  return { ok: true, eventId: data ?? undefined }
}
