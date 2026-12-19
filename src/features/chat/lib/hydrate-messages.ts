import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  ChatMessage,
  Database,
  ImportSource,
  Profile,
  Task,
} from '@/types/database'
import type {
  ChatMessageEventRef,
  ChatMessageLeadRef,
  ChatMessageQuoteRef,
  ChatMessageTaskRef,
  ChatMessageVehicleRef,
  ChatMessageWithRefs,
} from '../types'

/**
 * Resuelve una tanda de `chat_messages` crudos a `ChatMessageWithRefs[]`
 * (ficha de evento/tarea/vehículo/lead/cotización + nombre del remitente),
 * acotando las consultas de seguimiento a los ids de ESA tanda — la regla de
 * .claude/rules/datos.md de "acotar una query de seguimiento a los ids de una página ya
 * paginada". Puro respecto de I/O propio: recibe el cliente de Supabase
 * (server o browser, mismo tipo) para que `getChatMessages` (`server-only`,
 * pagina hacia atrás) y `fetchChatMessagesSince` (`.client.ts`, hacia
 * adelante para realtime) compartan esta lógica sin que ninguna importe a la
 * otra a través del límite servidor/cliente.
 *
 * vehicle_id/lead_id/quote_id corren bajo la RLS normal de
 * vehicles/leads_safe/quotes de QUIEN MIRA — a propósito, sin ningún
 * can_access_* derivado del chat (ver 20260905040000): si la fila no vuelve
 * acá, es porque esta sesión no tiene acceso propio, y la ficha queda inerte
 * (mismo contrato `omitido, nunca null` que event/task). lead_id SIEMPRE
 * contra `leads_safe`, nunca `leads`, para que el teléfono llegue
 * pre-enmascarado si algún día la vista previa lo necesitara — hoy ni
 * siquiera se pide, por eso el select de lead no lo incluye.
 */
async function resolveMessageRefs(
  supabase: SupabaseClient<Database>,
  messages: ChatMessage[],
): Promise<ChatMessageWithRefs[]> {
  const eventIds = [
    ...new Set(messages.flatMap((m) => (m.event_id ? [m.event_id] : []))),
  ]
  const taskIds = [
    ...new Set(messages.flatMap((m) => (m.task_id ? [m.task_id] : []))),
  ]
  const vehicleIds = [
    ...new Set(messages.flatMap((m) => (m.vehicle_id ? [m.vehicle_id] : []))),
  ]
  const leadIds = [
    ...new Set(messages.flatMap((m) => (m.lead_id ? [m.lead_id] : []))),
  ]
  const quoteIds = [
    ...new Set(messages.flatMap((m) => (m.quote_id ? [m.quote_id] : []))),
  ]
  const senderIds = [...new Set(messages.map((m) => m.sender_id))]

  const [
    { data: events },
    { data: tasks },
    { data: vehicles },
    { data: quotesRaw },
    { data: senders },
  ] = await Promise.all([
    eventIds.length > 0
      ? supabase
          .from('events')
          .select(
            'id, title, description, starts_at, ends_at, location, status, visibility, created_by',
          )
          .in('id', eventIds)
          .returns<ChatMessageEventRef[]>()
      : Promise.resolve({ data: [] as ChatMessageEventRef[] }),
    taskIds.length > 0
      ? supabase
          .from('tasks')
          .select(
            'id, title, description, due_at, status, assignee_id, created_by',
          )
          .in('id', taskIds)
          .returns<
            Pick<
              Task,
              | 'id'
              | 'title'
              | 'description'
              | 'due_at'
              | 'status'
              | 'assignee_id'
              | 'created_by'
            >[]
          >()
      : Promise.resolve({
          data: [] as Pick<
            Task,
            | 'id'
            | 'title'
            | 'description'
            | 'due_at'
            | 'status'
            | 'assignee_id'
            | 'created_by'
          >[],
        }),
    vehicleIds.length > 0
      ? supabase
          .from('vehicles')
          .select('id, name, lot')
          .in('id', vehicleIds)
          .returns<ChatMessageVehicleRef[]>()
      : Promise.resolve({ data: [] as ChatMessageVehicleRef[] }),
    quoteIds.length > 0
      ? supabase
          .from('quotes')
          .select(
            'id, title, import_source, computed_total_usd, dealer_container, dealer_pair_id, lead_id',
          )
          .in('id', quoteIds)
          .returns<
            (Pick<
              ChatMessageQuoteRef,
              | 'id'
              | 'title'
              | 'import_source'
              | 'computed_total_usd'
              | 'dealer_container'
              | 'dealer_pair_id'
            > & { lead_id: string | null })[]
          >()
      : Promise.resolve({
          data: [] as (Pick<
            ChatMessageQuoteRef,
            | 'id'
            | 'title'
            | 'import_source'
            | 'computed_total_usd'
            | 'dealer_container'
            | 'dealer_pair_id'
          > & { lead_id: string | null })[],
        }),
    senderIds.length > 0
      ? supabase
          .from('profiles')
          .select('id, full_name')
          .in('id', senderIds)
          .returns<Pick<Profile, 'id' | 'full_name'>[]>()
      : Promise.resolve({ data: [] as Pick<Profile, 'id' | 'full_name'>[] }),
  ])

  const taskRows = tasks ?? []
  const assigneeIds = [...new Set(taskRows.map((t) => t.assignee_id))]
  const { data: assignees } =
    assigneeIds.length > 0
      ? await supabase
          .from('profiles')
          .select('id, full_name')
          .in('id', assigneeIds)
          .returns<Pick<Profile, 'id' | 'full_name'>[]>()
      : { data: [] as Pick<Profile, 'id' | 'full_name'>[] }

  // `lead_id` directo (kind = 'lead') + el de cada cotización previa
  // (`quotes.lead_id`) comparten UN solo fetch a `leads_safe` — ninguno de
  // los dos justifica su propia consulta.
  const quoteRows = quotesRaw ?? []
  const leadFetchIds = [
    ...new Set([
      ...leadIds,
      ...quoteRows.flatMap((q) => (q.lead_id ? [q.lead_id] : [])),
    ]),
  ]
  const { data: leads } =
    leadFetchIds.length > 0
      ? await supabase
          .from('leads_safe')
          .select('id, full_name')
          .in('id', leadFetchIds)
          .returns<ChatMessageLeadRef[]>()
      : { data: [] as ChatMessageLeadRef[] }

  const eventById = new Map((events ?? []).map((e) => [e.id, e]))
  const nameById = new Map((assignees ?? []).map((p) => [p.id, p.full_name]))
  const taskById = new Map<string, ChatMessageTaskRef>(
    taskRows.map((t) => [
      t.id,
      { ...t, assignee_name: nameById.get(t.assignee_id) ?? null },
    ]),
  )
  const vehicleById = new Map((vehicles ?? []).map((v) => [v.id, v]))
  const leadById = new Map((leads ?? []).map((l) => [l.id, l]))
  const quoteById = new Map<string, ChatMessageQuoteRef>(
    quoteRows.map((q) => [
      q.id,
      {
        id: q.id,
        title: q.title,
        import_source: q.import_source as ImportSource,
        computed_total_usd: q.computed_total_usd,
        dealer_container: q.dealer_container,
        dealer_pair_id: q.dealer_pair_id,
        lead_name: q.lead_id
          ? (leadById.get(q.lead_id)?.full_name ?? null)
          : null,
      },
    ]),
  )
  const senderNameById = new Map(
    (senders ?? []).map((p) => [p.id, p.full_name]),
  )

  return messages.map((m) => {
    const event = m.event_id != null ? eventById.get(m.event_id) : undefined
    const task = m.task_id != null ? taskById.get(m.task_id) : undefined
    const vehicle =
      m.vehicle_id != null ? vehicleById.get(m.vehicle_id) : undefined
    const lead = m.lead_id != null ? leadById.get(m.lead_id) : undefined
    const quote = m.quote_id != null ? quoteById.get(m.quote_id) : undefined

    return {
      ...m,
      sender_name: senderNameById.get(m.sender_id) ?? null,
      ...(event ? { event } : {}),
      ...(task ? { task } : {}),
      ...(vehicle ? { vehicle } : {}),
      ...(lead ? { lead } : {}),
      ...(quote ? { quote } : {}),
    }
  })
}

/**
 * `resolveMessageRefs` + la cita de `reply_to_message_id`, un solo nivel.
 *
 * El mensaje citado se trae con un SELECT normal bajo la sesión de QUIEN
 * MIRA la respuesta — la RLS de lectura (`deleted_at IS NULL AND
 * is_chat_member(conversation_id)`) hace todo el trabajo de acceso: si ya no
 * vuelve (borrado suave, o cualquier otra razón por la que la policy lo
 * excluya), `reply_to` queda omitido y la UI degrada a "mensaje eliminado".
 * Por el CHECK estructural de 20260905050000 (`reply_target_in_conversation`
 * en el WITH CHECK de "chat_messages: insertar") un mensaje citado NUNCA
 * pertenece a otra conversación, así que en la práctica este SELECT nunca
 * filtra por membresía ajena — pero si esa garantía cambiara algún día,
 * `is_chat_member` lo seguiría bloqueando: no hay ningún atajo que dependa
 * solo del CHECK de escritura.
 *
 * SIN CASCADA a propósito: la fila citada se resuelve con el mismo
 * `resolveMessageRefs` de arriba, nunca con `hydrateChatMessages` — así que
 * si esa fila es a su vez una respuesta, su propio `reply_to_message_id` se
 * ignora. "Responder a una respuesta" cita una sola vez, no en cadena.
 */
export async function hydrateChatMessages(
  supabase: SupabaseClient<Database>,
  messages: ChatMessage[],
): Promise<ChatMessageWithRefs[]> {
  const resolved = await resolveMessageRefs(supabase, messages)

  const replyToIds = [
    ...new Set(
      messages.flatMap((m) =>
        m.reply_to_message_id ? [m.reply_to_message_id] : [],
      ),
    ),
  ]
  if (replyToIds.length === 0) {
    return resolved
  }

  const { data: replyRows } = await supabase
    .from('chat_messages')
    .select('*')
    .in('id', replyToIds)
    .returns<ChatMessage[]>()

  const replyResolved = await resolveMessageRefs(supabase, replyRows ?? [])
  const replyById = new Map(replyResolved.map((r) => [r.id, r]))

  return resolved.map((m) => {
    const reply_to =
      m.reply_to_message_id != null
        ? replyById.get(m.reply_to_message_id)
        : undefined
    return reply_to ? { ...m, reply_to } : m
  })
}
