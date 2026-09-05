'use client'

import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/modal'
import { createEveryoneConversation } from '@/features/chat/actions/conversation-actions'

/**
 * Confirmar "Equipo completo" — sin campos, sin checklist, así que el
 * patrón sr-only + puente de `NewConversationModal`/`ChatCreateModal` no
 * aplica acá (no hay ningún `checked`/`value` que un `form.reset()` pueda
 * revertir). El guard `submittingRef` se mantiene igual: una doble llamada
 * real se autocorrige sola vía el índice único parcial de la base (la
 * segunda recibe el mensaje de "ya existe"), pero evita el parpadeo de un
 * segundo error confuso.
 */
export function CreateEveryoneConversationModal({
  onClose,
  onCreated,
}: {
  onClose: () => void
  /** Ver `NewConversationModal#onCreated` — mismo criterio, mismo motivo. */
  onCreated?: (conversationId: string) => void
}) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const submittingRef = useRef(false)

  function onConfirm() {
    if (submittingRef.current) {
      return
    }
    submittingRef.current = true
    startTransition(async () => {
      const res = await createEveryoneConversation()
      if (res.error) {
        submittingRef.current = false
        setError(res.error)
        return
      }
      toast.success('Se creó la conversación de Equipo completo.')
      onClose()
      if (onCreated) {
        onCreated(res.conversationId!)
      } else {
        router.push(`/chat?c=${res.conversationId}`)
      }
    })
  }

  return (
    <Modal open onClose={onClose} title="Crear Equipo completo">
      <div className="space-y-4">
        <p className="text-sm text-(--color-ink-soft)">
          Vas a crear el grupo de Equipo completo, con todos los perfiles de la
          empresa como miembros. Solo puede existir uno — esta acción no se
          puede repetir ni deshacer desde acá.
        </p>
        {error && <p className="text-sm text-(--color-rust-ink)">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-(--color-line) pt-4">
          <button type="button" onClick={onClose} className="btn btn-ghost">
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={pending}
            className="btn btn-primary"
          >
            Crear Equipo completo
          </button>
        </div>
      </div>
    </Modal>
  )
}
