import type {
  ChatConversationKind,
  ChatConversationSummary,
  ChatMessage,
  EventRow,
  Task,
  UserRole,
} from '@/types/database'

export type ChatConversationListItem = ChatConversationSummary & {
  display_name: string
}

/** Roster de una conversación para el checklist del modal de crear evento/tarea. */
export interface ChatConversationMemberOption {
  id: string
  full_name: string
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

export interface ChatMessageWithRefs extends ChatMessage {
  sender_name: string | null
  event?: ChatMessageEventRef
  task?: ChatMessageTaskRef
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
