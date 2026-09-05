'use client'

import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/modal'
import { Field } from '@/components/ui/ui'
import { cn } from '@/lib/utils'
import { createConversation } from '@/features/chat/actions/conversation-actions'
import type { ChatConversationMemberOption } from '@/features/chat/types'

/**
 * "Nuevo directo"/"Nuevo grupo" — mismo molde que `ChatCreateModal`
 * (`message-timeline/chat-create-modal.tsx`), por el mismo motivo: React 19
 * resetea los campos NO CONTROLADOS de un `<form action={fn}>` cuando esa
 * función termina, sin mirar si el resultado fue éxito o `{error}`, y un
 * `checked` de radio/checkbox controlado no sobrevive ese reset como sí lo
 * hace un `value` de texto — así que los radios/checkboxes visibles son
 * `sr-only` (con un `<span>` aparte pintado desde el estado de React) y un
 * `<input type="text">` puente por valor seleccionado es quien realmente
 * alimenta el `FormData`. El guard `submittingRef` corta un doble `click()`
 * nativo antes de que React re-renderice con el botón deshabilitado — dos
 * llamadas reales a `createConversation` crearían dos grupos de verdad.
 *
 * `direct`: selección única (radios reales, sin sentinela "Solo yo" — un
 * directo exige exactamente un destinatario ajeno). `group`: nombre +
 * multi-selección, sin piso de miembros (la RPC permite un grupo de una
 * sola persona).
 */
export function NewConversationModal({
  mode,
  candidates,
  onClose,
  onCreated,
}: {
  mode: 'direct' | 'group'
  candidates: ChatConversationMemberOption[]
  onClose: () => void
  /**
   * Cuando está presente (el widget flotante), reemplaza la navegación a
   * `/chat?c=` — el widget se queda donde está y solo actualiza su propio
   * estado. Ausente, se comporta igual que siempre (la pantalla `/chat`).
   */
  onCreated?: (conversationId: string) => void
}) {
  const isGroup = mode === 'group'
  const router = useRouter()
  const [name, setName] = useState('')
  const [memberId, setMemberId] = useState<string | null>(null)
  const [memberIds, setMemberIds] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const submittingRef = useRef(false)

  function toggleMember(id: string) {
    setMemberIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    )
  }

  function onSubmit(fd: FormData) {
    if (submittingRef.current) {
      return
    }
    submittingRef.current = true
    startTransition(async () => {
      const res = isGroup
        ? await createConversation({
            kind: 'group',
            name: fd.get('name') as string,
            memberIds: fd.getAll('memberIds') as string[],
          })
        : await createConversation({
            kind: 'direct',
            memberIds: [fd.get('memberId') as string],
          })

      if (res.error) {
        submittingRef.current = false
        setError(res.error)
        return
      }

      toast.success(isGroup ? 'Grupo creado.' : 'Abriste la conversación.')
      onClose()
      if (onCreated) {
        onCreated(res.conversationId!)
      } else {
        router.push(`/chat?c=${res.conversationId}`)
      }
    })
  }

  const canSubmit = isGroup ? name.trim() !== '' : memberId != null

  return (
    <Modal
      open
      onClose={onClose}
      title={isGroup ? 'Nuevo grupo' : 'Nuevo directo'}
    >
      <form action={onSubmit} className="space-y-4">
        {error && <p className="text-sm text-(--color-rust-ink)">{error}</p>}

        {isGroup && (
          <Field label="Nombre *">
            <input
              name="name"
              required
              autoFocus
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
        )}

        <Field label={isGroup ? 'Miembros' : 'Con quién *'}>
          <div className="max-h-72 space-y-1.5 overflow-y-auto rounded-lg border border-(--color-line) p-3">
            {candidates.length === 0 ? (
              <p className="text-sm text-(--color-ink-faint)">
                No hay nadie más para elegir.
              </p>
            ) : isGroup ? (
              candidates.map((c) => {
                const checked = memberIds.includes(c.id)
                return (
                  <label
                    key={c.id}
                    className="flex cursor-pointer items-center gap-2 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleMember(c.id)}
                      className="sr-only"
                    />
                    <span
                      aria-hidden
                      className={cn(
                        'flex h-4 w-4 shrink-0 items-center justify-center rounded border-2',
                        checked
                          ? 'border-(--color-copper) bg-(--color-copper)'
                          : 'border-line-strong',
                      )}
                    >
                      {checked && (
                        <span className="h-1.5 w-2 -rotate-45 border-b-2 border-l-2 border-white" />
                      )}
                    </span>
                    {c.full_name}
                  </label>
                )
              })
            ) : (
              candidates.map((c) => {
                const checked = memberId === c.id
                return (
                  <label
                    key={c.id}
                    className="flex cursor-pointer items-center gap-2 text-sm"
                  >
                    <input
                      type="radio"
                      name="member-option"
                      checked={checked}
                      onChange={() => setMemberId(c.id)}
                      className="sr-only"
                    />
                    <span
                      aria-hidden
                      className={cn(
                        'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2',
                        checked
                          ? 'border-(--color-copper)'
                          : 'border-line-strong',
                      )}
                    >
                      {checked && (
                        <span className="h-1.5 w-1.5 rounded-full bg-(--color-copper)" />
                      )}
                    </span>
                    {c.full_name}
                  </label>
                )
              })
            )}
          </div>
          {/*
            Puente a FormData — ver el comment de cabecera: un
            checkbox/radio `checked` no sobrevive el reset nativo de un
            `<form action={fn}>` fallido, un input de texto controlado sí.
          */}
          {isGroup ? (
            memberIds.map((id) => (
              <input
                key={id}
                type="text"
                name="memberIds"
                tabIndex={-1}
                aria-hidden="true"
                className="sr-only"
                value={id}
                onChange={() => {}}
              />
            ))
          ) : (
            <input
              type="text"
              name="memberId"
              tabIndex={-1}
              aria-hidden="true"
              className="sr-only"
              value={memberId ?? ''}
              onChange={() => {}}
            />
          )}
        </Field>

        <div className="flex justify-end gap-2 border-t border-(--color-line) pt-4">
          <button type="button" onClick={onClose} className="btn btn-ghost">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={pending || !canSubmit}
            className="btn btn-primary"
          >
            {isGroup ? 'Crear grupo' : 'Iniciar conversación'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
