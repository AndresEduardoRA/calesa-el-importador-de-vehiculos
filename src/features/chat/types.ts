import type {
  ChatConversationKind,
  ChatConversationSummary,
  ChatMessage,
  EventRow,
  ImportSource,
  LeadSafe,
  Quote,
  Task,
  UserRole,
  Vehicle,
} from '@/types/database'

export type ChatConversationListItem = ChatConversationSummary & {
  display_name: string
}

/** Roster de una conversación para el checklist del modal de crear evento/tarea. */
export interface ChatConversationMemberOption {
  id: string
  full_name: string
  /**
   * Omitido = desconocido (fuente sin esa columna, como
   * `getChatConversationMembers`/`Client`, sin cambios este round — ver
   * DECISIONES.md 2026-09-08). `/chat` SÍ lo trae, derivado de
   * `getChatConversationRoster` en `page.tsx`. `ChatCreateModal` lo trata
   * igual que `false` cuando falta: sigue siendo marcable, solo no muestra
   * el chip "Bloqueado" — nunca deja de ofrecer la opción por esto.
   */
  is_blocked?: boolean
}

/**
 * Roster completo de una conversación para el panel de detalle — a
 * diferencia de `ChatConversationMemberOption` (que excluye a quien pide y
 * no trae rol/estado, para el checklist del modal de crear evento/tarea),
 * este incluye a TODOS los miembros (quien lo pide también) con lo
 * necesario para mostrarlos: rol y si están bloqueados/dados de baja.
 */
export interface ChatConversationRosterMember {
  id: string
  full_name: string
  role: UserRole
  is_blocked: boolean
  is_active: boolean
}

/**
 * Ensanchado (`description`, `created_by`) más allá de lo que pinta
 * `MessageCard` para poder alimentar `EventQuickDrawer` completo (ver
 * `ChatFichaDrawer`) sin una segunda consulta — `created_by` además hace
 * falta para `canManageEvent`/`isEventInPersonalAgenda`.
 */
export type ChatMessageEventRef = Pick<
  EventRow,
  | 'id'
  | 'title'
  | 'description'
  | 'starts_at'
  | 'ends_at'
  | 'location'
  | 'status'
  | 'visibility'
  | 'created_by'
>

/** Ensanchado con `created_by` — hace falta para `isTaskInPersonalAgenda`. */
export type ChatMessageTaskRef = Pick<
  Task,
  | 'id'
  | 'title'
  | 'description'
  | 'due_at'
  | 'status'
  | 'assignee_id'
  | 'created_by'
> & {
  assignee_name: string | null
}

/**
 * Vista previa mínima para la tarjeta embebida — NO el registro completo: el
 * detalle completo (para `ChatFichaDrawer`) se trae aparte, on-open, vía los
 * `fetch*Full` de cada feature (mismo patrón que `LogisticsLeadView`/
 * `LogisticsQuoteView`). Deliberadamente sin teléfono en la de lead: la
 * tarjeta nunca necesita mostrarlo, así que ni siquiera se pide.
 */
export type ChatMessageVehicleRef = Pick<Vehicle, 'id' | 'name' | 'lot'>
export type ChatMessageLeadRef = Pick<LeadSafe, 'id' | 'full_name'>
export type ChatMessageQuoteRef = Pick<
  Quote,
  | 'id'
  | 'title'
  | 'import_source'
  | 'computed_total_usd'
  | 'dealer_container'
  | 'dealer_pair_id'
> & {
  import_source: ImportSource
  /** Resuelto aparte contra `leads_safe` — `quotes.lead_id` no lo trae. */
  lead_name: string | null
}

export interface ChatMessageWithRefs extends ChatMessage {
  sender_name: string | null
  event?: ChatMessageEventRef
  task?: ChatMessageTaskRef
  vehicle?: ChatMessageVehicleRef
  lead?: ChatMessageLeadRef
  quote?: ChatMessageQuoteRef
  /**
   * Mensaje citado por `reply_to_message_id`, resuelto un solo nivel (nunca
   * trae su propio `reply_to` — ver `hydrateChatMessages`, "no en cascada").
   * Omitido (no `null`) cuando ya no es visible para quien mira: borrado
   * suave, o — igual que el resto de las fichas — cualquier otra razón por
   * la que "chat_messages: leer" no lo devuelva.
   */
  reply_to?: ChatMessageWithRefs
}

export type ActionResult = { ok?: boolean; error?: string }

export type CreateConversationInput = {
  kind: ChatConversationKind
  name?: string
  memberIds: string[]
  isEveryone?: boolean
}

export type CreateConversationResult = ActionResult & {
  conversationId?: string
}

export type SendMessageResult = ActionResult & { messageId?: string }

export type CreateChatEventInput = {
  conversationId: string
  title: string
  description?: string
  startsAt: string
  endsAt?: string
  location?: string
  /** Miembros marcados como destinatarios — vacío = "solo yo" (private). */
  selectedMemberIds: string[]
}

export type CreateChatEventResult = ActionResult & { eventId?: string }

export type CreateChatTaskInput = {
  conversationId: string
  title: string
  description?: string
  dueAt?: string
  /** Omitido = "Solo yo" (el creador queda como responsable). */
  assigneeId?: string
}

export type CreateChatTaskResult = ActionResult & { taskId?: string }
