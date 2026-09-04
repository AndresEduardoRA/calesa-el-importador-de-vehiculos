import type {
  ChatConversationKind,
  ChatConversationSummary,
  ChatMessage,
  EventRow,
  Task,
} from '@/types/database'

export type ChatConversationListItem = ChatConversationSummary & {
  display_name: string
}

export type ChatMessageEventRef = Pick<
  EventRow,
  | 'id'
  | 'title'
  | 'starts_at'
  | 'ends_at'
  | 'location'
  | 'status'
  | 'visibility'
>

export type ChatMessageTaskRef = Pick<
  Task,
  'id' | 'title' | 'due_at' | 'status' | 'assignee_id'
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
