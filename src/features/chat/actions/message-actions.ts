'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getCurrentProfile } from '@/features/auth/lib/auth'
import type { ActionResult, SendMessageResult } from '../types'

const BLOCKED_MESSAGE = 'Tu cuenta está bloqueada. Contacta al administrador.'
const NOT_MEMBER_MESSAGE = 'No sos miembro de esta conversación.'
const NO_REFERENCE_ACCESS_MESSAGE = 'No tenés acceso para referenciar esto.'

function readBody(formData: FormData): string {
  return String(formData.get('body') ?? '').trim()
}

/** `null` = no es una respuesta. Ver `MessageComposer` (input hidden `replyToMessageId`). */
function readReplyToMessageId(formData: FormData): string | null {
  const raw = formData.get('replyToMessageId')
  return typeof raw === 'string' && raw.length > 0 ? raw : null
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
  const replyToMessageId = readReplyToMessageId(formData)

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('chat_messages')
    .insert({
      conversation_id: conversationId,
      sender_id: profile.id,
      kind: 'text',
      body,
      reply_to_message_id: replyToMessageId,
    })
    .select('id')
    .single()

  if (error) {
    // "chat_messages: insertar" exige sender_id = auth.uid() (siempre
    // cierto acá) AND is_chat_member(conversation_id) — un 42501 solo puede
    // ser eso: no-miembro y conversación inexistente son indistinguibles
    // bajo RLS (is_chat_member da false en los dos casos), y está bien que
    // lo sean — distinguirlos revelaría si un id existe o no. Desde
    // 20260905050000 el mismo 42501 también cubre "citaste un mensaje de
    // otra conversación" (reply_target_in_conversation) — mismo criterio:
    // no distinguir el motivo evita revelar que ese id existe en otro lado.
    if (error.code === '42501') {
      return { error: NOT_MEMBER_MESSAGE }
    }
    return { error: error.message }
  }

  revalidatePath('/chat')
  return { ok: true, messageId: data.id }
}

/**
 * Referenciar un vehículo/lead/cotización EXISTENTE (no crea nada, a
 * diferencia de `createChatEvent`/`createChatTask`) — un INSERT de una sola
 * fila, sin RPC: el gate real es enteramente el `WITH CHECK` de
 * "chat_messages: insertar" (`can_see_vehicle_directly`/
 * `can_see_lead_directly`/`can_see_quote_directly`, 20260905040000).
 *
 * El `42501` de acá puede significar "no sos miembro de la conversación" O
 * "no alcanzás ese lead por tus propias reglas" — a propósito no se
 * distingue en el mensaje: hacerlo revelaría que el id existe aunque no
 * tengas acceso (la misma fuga chica que la ficha ya evita al no mostrar el
 * nombre — ver `message-card.tsx`).
 *
 * Para "varias referencias + texto en un mismo envío": el compositor llama
 * esta función (o `sendTextMessage`) una vez por cada parte, en SECUENCIA —
 * no hay una variante "batch" a propósito, ver README de `chat`.
 */
export async function sendReferenceMessage(
  conversationId: string,
  kind: 'vehicle' | 'lead' | 'quote',
  refId: string,
): Promise<SendMessageResult> {
  const profile = await getCurrentProfile()
  if (!profile) {
    return { error: 'No autenticado' }
  }
  if (profile.is_blocked) {
    return { error: BLOCKED_MESSAGE }
  }

  const payload =
    kind === 'vehicle'
      ? { vehicle_id: refId }
      : kind === 'lead'
        ? { lead_id: refId }
        : { quote_id: refId }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('chat_messages')
    .insert({
      conversation_id: conversationId,
      sender_id: profile.id,
      kind,
      ...payload,
    })
    .select('id')
    .single()

  if (error) {
    if (error.code === '42501') {
      return { error: NO_REFERENCE_ACCESS_MESSAGE }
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
