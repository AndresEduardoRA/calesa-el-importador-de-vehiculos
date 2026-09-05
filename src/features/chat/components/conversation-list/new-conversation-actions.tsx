'use client'

import { useState } from 'react'
import { Building2, UserPlus, Users } from 'lucide-react'
import { NewConversationModal } from './new-conversation-modal'
import { CreateEveryoneConversationModal } from './create-everyone-conversation-modal'
import type { ChatConversationMemberOption } from '@/features/chat/types'

/**
 * Botones explícitos, no un menú desplegable — mismo criterio que la barra
 * de acciones del composer (2-3 opciones no ameritan un primitivo de menú
 * nuevo). "Equipo completo" ni se pinta para quien no es admin/owner: un
 * botón visible que el servidor va a rechazar de todos modos confunde más
 * que no tenerlo (`canCreateEveryone` viene de `profile.role`, calculado en
 * el servidor — la aplicación real sigue siendo RLS +
 * `checkAdminOrOwner()` en `createEveryoneConversation`, esto es solo la
 * primera capa).
 */
export function NewConversationActions({
  candidates,
  canCreateEveryone,
  onCreated,
}: {
  candidates: ChatConversationMemberOption[]
  canCreateEveryone: boolean
  /** Ver `NewConversationModal#onCreated` — reusado tal cual por el widget. */
  onCreated?: (conversationId: string) => void
}) {
  const [open, setOpen] = useState<'direct' | 'group' | 'equipo' | null>(null)

  return (
    <>
      <div className="flex gap-1.5">
        <button
          type="button"
          onClick={() => setOpen('direct')}
          aria-label="Nuevo directo"
          title="Nuevo directo"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-(--color-ink-soft) hover:bg-(--color-surface-2)"
        >
          <UserPlus size={16} />
        </button>
        <button
          type="button"
          onClick={() => setOpen('group')}
          aria-label="Nuevo grupo"
          title="Nuevo grupo"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-(--color-ink-soft) hover:bg-(--color-surface-2)"
        >
          <Users size={16} />
        </button>
        {canCreateEveryone && (
          <button
            type="button"
            onClick={() => setOpen('equipo')}
            aria-label="Equipo completo"
            title="Equipo completo"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-(--color-ink-soft) hover:bg-(--color-surface-2)"
          >
            <Building2 size={16} />
          </button>
        )}
      </div>

      {(open === 'direct' || open === 'group') && (
        <NewConversationModal
          mode={open}
          candidates={candidates}
          onClose={() => setOpen(null)}
          {...(onCreated ? { onCreated } : {})}
        />
      )}
      {open === 'equipo' && (
        <CreateEveryoneConversationModal
          onClose={() => setOpen(null)}
          {...(onCreated ? { onCreated } : {})}
        />
      )}
    </>
  )
}
