'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getCurrentProfile } from '@/features/auth/lib/auth'
import type {
  ActionResult,
  CreateConversationInput,
  CreateConversationResult,
} from '../types'

const BLOCKED_MESSAGE = 'Tu cuenta está bloqueada. Contacta al administrador.'

/**
 * Envuelve `create_chat_conversation` (20260904030000) — no reimplementa los
 * dos INSERT. Si el directo ya existe, la RPC devuelve esa conversación en
 * vez de fallar; el llamante recibe su id igual que si fuera nueva, no hace
 * falta distinguir los dos casos.
 */
export async function createConversation(
  input: CreateConversationInput,
): Promise<CreateConversationResult> {
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('create_chat_conversation', {
    p_kind: input.kind,
    // El tipo generado dice `string` (los args de función no cargan
    // nullability), pero `p_name text` sin NOT NULL acepta NULL en runtime
    // — y lo necesita para 'direct' (el CHECK de la tabla exige name NULL).
    p_name: (input.name ?? null) as string,
    p_member_ids: input.memberIds,
    p_is_everyone: input.isEveryone ?? false,
  })

  if (error) {
    // Único 42501 posible acá una vez pasado assert_not_blocked() adentro
    // del RPC: el gate de rol de is_everyone (20260904020000) fallando en
    // el WITH CHECK de "chat_conversations: insertar" — se traduce en vez
    // de dejar pasar el texto crudo de la violación de RLS.
    if (error.code === '42501') {
      return {
        error:
          'Solo un admin o dueño puede crear la conversación de Equipo completo.',
      }
    }
    if (error.code === '23503') {
      return { error: 'Uno de los usuarios seleccionados no existe.' }
    }
    return { error: error.message }
  }

  revalidatePath('/chat')
  return { ok: true, conversationId: data ?? undefined }
}

export async function markConversationRead(
  conversationId: string,
): Promise<ActionResult> {
  const profile = await getCurrentProfile()
  if (!profile) {
    return { error: 'No autenticado' }
  }
  if (profile.is_blocked) {
    return { error: BLOCKED_MESSAGE }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('chat_conversation_members')
    .update({ last_read_at: new Date().toISOString() })
    .eq('conversation_id', conversationId)
    .eq('member_id', profile.id)
    .select('conversation_id')
    .maybeSingle()

  if (error) {
    return { error: error.message }
  }
  // Un no-miembro no rompe RLS acá: el UPDATE simplemente no matchea
  // ninguna fila bajo "chat_conversation_members: editar" (USING member_id
  // = auth.uid()), así que Supabase no lo reporta como error por sí solo.
  if (!data) {
    return { error: 'No sos miembro de esta conversación.' }
  }

  revalidatePath('/chat')
  return { ok: true }
}
