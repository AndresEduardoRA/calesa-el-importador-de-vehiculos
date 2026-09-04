'use client'

import { useState, useTransition } from 'react'
import { Send } from 'lucide-react'
import { sendTextMessage } from '@/features/chat/actions/message-actions'

/**
 * `sendTextMessage` nunca tira — siempre `{ok}`/`{error}` (bloqueado,
 * no-miembro, vacío...) — así que para React 19 un `<form action={fn}>`
 * "termina bien" tanto si hubo error como si no, y resetea los campos NO
 * CONTROLADOS al terminar (el bug ya documentado dos veces en
 * `docs/ESTADO.md`, fila `agenda`, arreglado en
 * `agenda/components/agenda-parts/event-form-fields.tsx`). `body` es un
 * único campo de texto libre — el caso simple de ese arreglo: un
 * `value`/`onChange` controlado sobrevive al reset porque React lo vuelve a
 * escribir en cada render, así que alcanza con no vaciarlo en la rama de
 * error (no hace falta el puente de input de texto que sí necesitaron
 * `visibility`/`recipients`, por `checked`, no aplica acá).
 */
export function MessageComposer({
  conversationId,
}: {
  conversationId: string
}) {
  const [body, setBody] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function onSubmit(formData: FormData) {
    startTransition(async () => {
      const res = await sendTextMessage(conversationId, formData)
      if (res.error) {
        setError(res.error)
        return
      }
      setError(null)
      setBody('')
    })
  }

  return (
    <form action={onSubmit} className="border-t border-(--color-line) p-3">
      {error && <p className="mb-2 text-xs text-(--color-rust-ink)">{error}</p>}
      <div className="flex items-end gap-2">
        <textarea
          name="body"
          rows={1}
          placeholder="Escribí un mensaje…"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          className="textarea max-h-32 min-h-10 flex-1 resize-none py-2"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              e.currentTarget.form?.requestSubmit()
            }
          }}
        />
        <button
          type="submit"
          disabled={pending || body.trim() === ''}
          aria-label="Enviar mensaje"
          className="btn btn-primary h-10 w-10 shrink-0 justify-center rounded-full px-0"
        >
          <Send size={16} />
        </button>
      </div>
    </form>
  )
}
