'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getCurrentProfile } from '@/features/auth/lib/auth'
import type { CreateChatTaskInput, CreateChatTaskResult } from '../types'

const BLOCKED_MESSAGE = 'Tu cuenta está bloqueada. Contacta al administrador.'

/**
 * Envuelve `create_chat_task` (20260904060000) — no reimplementa los 2
 * INSERT (`tasks`, `chat_messages`). La RPC valida que el responsable sea
 * miembro de la conversación (o el propio creador, "Solo yo"); acá no se
 * repite esa validación, solo se deja pasar `error.message` tal cual.
 */
export async function createChatTask(
  input: CreateChatTaskInput,
): Promise<CreateChatTaskResult> {
  const profile = await getCurrentProfile()
  if (!profile) {
    return { error: 'No autenticado' }
  }
  if (profile.is_blocked) {
    return { error: BLOCKED_MESSAGE }
  }

  const title = input.title.trim()
  if (!title) {
    return { error: 'La tarea necesita un título.' }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('create_chat_task', {
    p_conversation_id: input.conversationId,
    p_title: title,
    p_description: (input.description ?? null) as string,
    p_due_at: (input.dueAt ?? null) as string,
    ...(input.assigneeId ? { p_assignee_id: input.assigneeId } : {}),
  })

  if (error) {
    return { error: error.message }
  }

  revalidatePath('/chat')
  return { ok: true, taskId: data ?? undefined }
}
