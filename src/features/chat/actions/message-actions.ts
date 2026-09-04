'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getCurrentProfile } from '@/features/auth/lib/auth'
import type { ActionResult, SendMessageResult } from '../types'

const BLOCKED_MESSAGE = 'Tu cuenta está bloqueada. Contacta al administrador.'
const NOT_MEMBER_MESSAGE = 'No sos miembro de esta conversación.'

function readBody(formData: FormData): string {
  return String(formData.get('body') ?? '').trim()
}

export async function sendTextMessage(
  conversationId: string,
  formData: FormData,
): Promise<SendMessageResult> {
  const profile = await getCurrentProfile()
  if (!profile) {
    return { error: 'No autenticado' }
  }
  if (profile.is_blocked) {
    return { error: BLOCKED_MESSAGE }
  }

  const body = readBody(formData)
  if (!body) {
    return { error: 'El mensaje no puede estar vacío.' }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('chat_messages')
    .insert({
      conversation_id: conversationId,
      sender_id: profile.id,
      kind: 'text',
      body,
    })
    .select('id')
    .single()

  if (error) {
    // "chat_messages: insertar" exige sender_id = auth.uid() (siempre
    // cierto acá) AND is_chat_member(conversation_id) — un 42501 solo puede
    // ser eso: no-miembro y conversación inexistente son indistinguibles
    // bajo RLS (is_chat_member da false en los dos casos), y está bien que
    // lo sean — distinguirlos revelaría si un id existe o no.
    if (error.code === '42501') {
      return { error: NOT_MEMBER_MESSAGE }
    }
    return { error: error.message }
  }

  revalidatePath('/chat')
  return { ok: true, messageId: data.id }
}

export async function editMessage(
  messageId: string,
  formData: FormData,
): Promise<ActionResult> {
  const profile = await getCurrentProfile()
  if (!profile) {
    return { error: 'No autenticado' }
  }
  if (profile.is_blocked) {
    return { error: BLOCKED_MESSAGE }
  }

  const body = readBody(formData)
  if (!body) {
    return { error: 'El mensaje no puede estar vacío.' }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('chat_messages')
    .update({ body })
    .eq('id', messageId)
    .eq('sender_id', profile.id)
    .is('deleted_at', null)
    .select('id')
    .maybeSingle()

  if (error) {
    // chat_messages_payload_chk exige body IS NULL para kind = event/task —
    // solo `body` está concedido para UPDATE, así que intentar editar una
    // ficha de evento/tarea llega hasta acá y viola el CHECK.
    if (error.code === '23514') {
      return { error: 'Solo se pueden editar mensajes de texto.' }
    }
    return { error: error.message }
  }
  if (!data) {
    return { error: 'Mensaje no encontrado o no te pertenece.' }
  }

  revalidatePath('/chat')
  return { ok: true }
}

/**
 * Borrado suave vía RPC SECURITY DEFINER (delete_chat_message,
 * 20260904010000): un `.update({ deleted_at })` directo viola RLS siempre —
 * la policy de SELECT ("chat_messages: leer") exige deleted_at IS NULL y
 * Postgres la aplica también a la fila resultante del UPDATE. Mismo patrón
 * que `agenda/actions.ts#deleteEvent` con `delete_event`. Sin
 * `getCurrentProfile()` acá: el RPC ya llama assert_authenticated()/
 * assert_not_blocked() y da mensaje amigable solo.
 */
export async function deleteMessage(messageId: string): Promise<ActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('delete_chat_message', {
    p_message_id: messageId,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/chat')
  return { ok: true }
}
