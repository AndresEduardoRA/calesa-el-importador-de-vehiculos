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

// ───────────────────────────────────────────────────────────────────────────
// Tareas sueltas — una tarea que nace acá, sin conversación de chat
// (`20260905020000_standalone_tasks.sql`).
//
// Hasta esa migración toda tarea nacía en el chat, vía `create_chat_task`.
// Estas dos actions son el otro origen. No hay RPC de alta a propósito: una
// tarea suelta es UNA fila, así que no hay atomicidad que proteger — el
// motivo por el que `create_chat_task` sí es RPC es que escribe `tasks` y
// `chat_messages` juntas. Mismo criterio que `createEvent` acá arriba, que
// también inserta directo.
// ───────────────────────────────────────────────────────────────────────────

/**
 * Crea una tarea sin conversación, desde la agenda.
 *
 * El gate real es la policy `"tasks: insertar"` (`created_by = auth.uid()` y
 * no bloqueado), no esta función: un `POST /rest/v1/tasks` no pasa por ninguna
 * Server Action. Lo que se valida acá es de PRODUCTO, no de permisos —
 * `due_at` es obligatorio porque el punto de entrada es un calendario y una
 * tarea sin fecha no tiene dónde aparecer en él. La columna sigue siendo
 * `nullable` para las tareas del chat, y `due_at` no figura en ninguna policy,
 * así que no otorga acceso: por eso su regla puede vivir del lado del producto
 * (ver el criterio de `20260904090000` sobre qué columnas son peligrosas).
 *
 * `assignee_id` vacío = "Solo yo" (el creador queda como responsable), igual
 * que el `coalesce(p_assignee_id, v_me)` de `create_chat_task`.
 */
export async function createAgendaTask(
  formData: FormData,
): Promise<ActionResult & { taskId?: string }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const title = s(formData.get('title'))
  if (!title) {
    return { error: 'La tarea necesita un título.' }
  }

  const dueAt = s(formData.get('due_at'))
  if (!dueAt) {
    return { error: 'La fecha de vencimiento es obligatoria.' }
  }

  const { data, error } = await supabase
    .from('tasks')
    .insert({
      title,
      description: s(formData.get('description')),
      due_at: dueAt,
      assignee_id: s(formData.get('assignee_id')) ?? user.id,
      created_by: user.id,
    })
    .select('id')
    .single()
  if (error) {
    return { error: error.message }
  }

  revalidatePath('/agenda')
  return { ok: true, taskId: data.id }
}

/**
 * Cambia el responsable de una tarea.
 *
 * Pasa por `reassign_task` obligatoriamente: `tasks.assignee_id` salió del
 * `GRANT UPDATE` en `20260904090000` porque es una columna que OTORGA LECTURA
 * (es rama de `"tasks: leer"`), así que un `.update({ assignee_id })` directo
 * falla con `42501`. La RPC hace cumplir la regla de no-concesión y decide por
 * origen de la tarea; acá no se repite ninguna de sus validaciones, sólo se
 * deja pasar `error.message` tal cual — mismo patrón que
 * `chat/actions/task-actions.ts#createChatTask`.
 */
export async function reassignAgendaTask(
  taskId: string,
  assigneeId: string,
): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { error } = await supabase.rpc('reassign_task', {
    p_task_id: taskId,
    p_assignee_id: assigneeId,
  })
  if (error) {
    return { error: error.message }
  }

  revalidatePath('/agenda')
  return { ok: true }
}

/**
 * Edita título/notas/vencimiento de una tarea. Nunca `assignee_id`: esa
 * columna salió del `GRANT UPDATE` (`20260904090000`) por otorgar lectura —
 * reasignar queda fuera de esta pantalla, ver `reassignAgendaTask`.
 */
export async function updateAgendaTask(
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

  const title = s(formData.get('title'))
  if (!title) {
    return { error: 'La tarea necesita un título.' }
  }

  const dueAt = s(formData.get('due_at'))
  if (!dueAt) {
    return { error: 'La fecha de vencimiento es obligatoria.' }
  }

  const { error } = await supabase
    .from('tasks')
    .update({
      title,
      description: s(formData.get('description')),
      due_at: dueAt,
    })
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }

  revalidatePath('/agenda')
  return { ok: true }
}

/** Completar/reabrir una tarea — `status` está en el GRANT, a diferencia de `assignee_id`. */
export async function setTaskStatus(
  id: string,
  status: 'pending' | 'completed' | 'cancelled',
): Promise<ActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.from('tasks').update({ status }).eq('id', id)
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/agenda')
  return { ok: true }
}
