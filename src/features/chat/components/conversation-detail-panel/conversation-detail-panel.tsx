'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Check, Pencil, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useUrlState } from '@/hooks/use-url-state'
import { useChatContext } from '../chat-provider'
import { renameConversation } from '@/features/chat/actions/conversation-actions'
import { describeConversationEventRule } from '@/features/chat/lib/conversation-rule-text'
import { applyFichaStatusChange } from '@/features/chat/lib/apply-ficha-status-change'
import { useFichaLiveSync } from '@/features/chat/hooks/use-ficha-live-sync'
import type {
  ChatConversationListItem,
  ChatConversationRosterMember,
  ChatMessageWithRefs,
} from '@/features/chat/types'
import { MemberRosterList } from './member-roster-list'
import { ConversationAgendaList } from './conversation-agenda-list'

/**
 * Panel de detalle de la conversación (`verPanel` del prototipo). Padre dueño
 * del estado (abierto/cerrado vía `?info=`, más la edición inline del nombre)
 * + hijos de solo
 * presentación (`MemberRosterList`, `ConversationAgendaList`) — mismo
 * patrón que `pipelines-tab.tsx`/`pipeline-config.tsx` para el rename
 * inline (pencil → input + check/x).
 */
export function ConversationDetailPanel({
  conversation,
  roster,
  agendaItems: initialAgendaItems,
  otherMemberIds,
  isCreator,
}: {
  conversation: ChatConversationListItem
  roster: ChatConversationRosterMember[]
  agendaItems: ChatMessageWithRefs[]
  otherMemberIds: string[]
  isCreator: boolean
}) {
  const [info, setInfo] = useUrlState('info')
  const router = useRouter()
  const [, startTransition] = useTransition()
  const { onFichaStatusChange, onReconnect } = useChatContext()

  const [isEditingName, setIsEditingName] = useState(false)
  const [nameDraft, setNameDraft] = useState(conversation.display_name)
  const [busy, setBusy] = useState(false)
  // Server-fetched una sola vez con la página, mismo criterio que
  // `initialMessages` en `MessageList` — se promueve a estado local solo
  // para reflejar un "marcar hecho" tocado desde `ChatFichaDrawer` en el
  // hilo (mismo evento, ver `use-chat-realtime.ts`), no para nada más.
  const [agendaItems, setAgendaItems] = useState(initialAgendaItems)

  useEffect(() => {
    return onFichaStatusChange((change) => {
      setAgendaItems((prev) => applyFichaStatusChange(prev, change))
    })
  }, [onFichaStatusChange])

  // Mismo mecanismo que el hilo: la señal de realtime sobre el
  // `chat_messages` que ancla cada ficha (`20260908140000`) mantiene esta
  // lista al día cuando el cambio vino de OTRA sesión — `onFichaStatusChange`
  // de arriba solo cubre lo que se tocó en esta pestaña.
  const resyncAgendaFichas = useFichaLiveSync(
    conversation.id,
    agendaItems,
    setAgendaItems,
  )
  useEffect(() => {
    return onReconnect(resyncAgendaFichas)
  }, [onReconnect, resyncAgendaFichas])

  if (info == null) {
    return null
  }

  const isGroup = conversation.kind === 'group'
  const canRename = isGroup && !conversation.is_everyone && isCreator

  function close() {
    void setInfo(null)
  }

  function startEdit() {
    setNameDraft(conversation.display_name)
    setIsEditingName(true)
  }

  async function saveEdit() {
    const name = nameDraft.trim()
    if (!name) {
      return
    }
    setBusy(true)
    const res = await renameConversation(conversation.id, name)
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setIsEditingName(false)
    toast.success('Grupo renombrado')
    startTransition(() => router.refresh())
  }

  return (
    <div
      className={cn(
        // Por debajo de `xl` (mobile incluido, donde el hilo ya ES pantalla
        // completa en cuanto hay conversación activa — este botón solo
        // existe dentro de MessageTimeline): overlay a 100% del contenedor
        // hilo+panel, nunca comprime la columna de al lado.
        'absolute inset-0 z-20 flex min-h-0 flex-col border-(--color-line) bg-(--color-paper-soft)',
        // `xl` y en adelante: dejar de ser overlay y volverse un hijo flex
        // más — tercera columna real de 296px (el mockup), el hilo se
        // angosta solo porque su contenedor padre es `flex`.
        'xl:static xl:inset-auto xl:w-74 xl:shrink-0 xl:border-l',
      )}
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="flex items-start gap-2 border-b border-(--color-line) px-4 py-3">
          <div className="min-w-0 flex-1">
            {isEditingName ? (
              <div className="flex items-center gap-1.5">
                <input
                  className="input min-w-0 flex-1 py-1 text-sm"
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      void saveEdit()
                    }
                    if (e.key === 'Escape') {
                      setIsEditingName(false)
                    }
                  }}
                  autoFocus
                  disabled={busy}
                />
                <button
                  type="button"
                  onClick={() => void saveEdit()}
                  disabled={busy}
                  className="btn btn-ghost btn-sm p-1 text-(--color-copper-dark)"
                  aria-label="Guardar nombre"
                >
                  <Check size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditingName(false)}
                  disabled={busy}
                  className="btn btn-ghost btn-sm p-1"
                  aria-label="Cancelar"
                >
                  <X size={14} />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <p className="min-w-0 flex-1 truncate text-sm font-semibold">
                  {conversation.display_name}
                </p>
                {canRename && (
                  <button
                    type="button"
                    onClick={startEdit}
                    className="btn btn-ghost btn-sm shrink-0 p-1"
                    title="Renombrar"
                    aria-label="Renombrar grupo"
                  >
                    <Pencil size={13} />
                  </button>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={close}
            className={cn(
              'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-(--color-ink-soft)',
              'hover:bg-(--color-surface-2)',
            )}
            aria-label="Cerrar panel"
          >
            <X size={15} />
          </button>
        </div>

        {isGroup && (
          <div className="border-b border-(--color-line) px-4 py-3.5">
            <p className="mb-2.5 text-[10.5px] font-semibold tracking-wider text-(--color-ink-faint) uppercase">
              Miembros · {roster.length}
            </p>
            <MemberRosterList members={roster} />
          </div>
        )}

        <div className="border-b border-(--color-line) px-4 py-3.5">
          <p className="mb-2.5 text-[10.5px] font-semibold tracking-wider text-(--color-ink-faint) uppercase">
            Eventos y tareas de este chat
          </p>
          {agendaItems.length > 0 ? (
            <ConversationAgendaList items={agendaItems} />
          ) : (
            <p className="text-[12px] text-(--color-ink-faint)">
              Todavía no hay eventos ni tareas en este chat.
            </p>
          )}
        </div>

        <div className="px-4 py-3.5">
          <div className="rounded-lg border border-(--color-line) bg-(--color-surface-2) px-3 py-2.5">
            <p className="text-[11.5px] leading-relaxed text-(--color-ink-soft)">
              {describeConversationEventRule(conversation, otherMemberIds)}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
