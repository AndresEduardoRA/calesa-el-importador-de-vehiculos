'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { TriangleAlert } from 'lucide-react'
import { updateAvailability } from '@/features/perfil/actions/queue-actions'

/**
 * Recordatorio del apagado en `web_advisor_queue.is_available`, visible en
 * todo el chrome de `(dashboard)` (montado desde `AppLayout`) mientras dure —
 * no solo en `/perfil`, que nadie vuelve a abrir después de apagarse. Resuelve
 * el modo de falla real: alguien se apaga un viernes y se olvida de
 * reactivarse el lunes.
 */
export function AvailabilityBanner() {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function reactivate() {
    startTransition(async () => {
      const res = await updateAvailability(true)
      if (res.error) {
        setError(res.error)
        return
      }
      setError(null)
      router.refresh()
    })
  }

  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-(--color-rust-ink)/40 bg-(--color-rust-soft) px-4 py-2 text-sm sm:px-6">
      <TriangleAlert size={15} className="shrink-0 text-(--color-rust-ink)" />
      <p className="min-w-0 flex-1 text-(--color-rust-ink)">
        Estás desconectado de la cola de contactos web: no se te van a asignar
        clientes nuevos.
        {error && <span className="block text-xs">{error}</span>}
      </p>
      <button
        type="button"
        onClick={reactivate}
        disabled={pending}
        className="btn btn-sm flex-none border border-(--color-rust-ink)/40 text-(--color-rust-ink) disabled:opacity-50"
      >
        {pending ? 'Reactivando…' : 'Reactivar'}
      </button>
    </div>
  )
}
