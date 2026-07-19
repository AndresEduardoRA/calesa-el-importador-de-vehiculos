'use client'

import { Check, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { ActionResult } from '@/features/agenda/types'

export function EventActions({
  id,
  status,
  onStatus,
}: {
  id: string
  status: string
  onStatus: (
    id: string,
    status: 'pending' | 'completed' | 'cancelled',
  ) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)

  async function go(fn: () => Promise<ActionResult>) {
    setBusy(true)
    await fn()
    setBusy(false)
    router.refresh()
  }

  return (
    <div className="flex items-center gap-1">
      {status !== 'completed' && (
        <button
          onClick={() => go(() => onStatus(id, 'completed'))}
          disabled={busy}
          title="Marcar completado"
          className="rounded p-1.5 text-(--color-ink-faint) hover:bg-(--color-pine-soft) hover:text-pine"
        >
          <Check size={15} />
        </button>
      )}
      {status !== 'cancelled' && (
        <button
          onClick={() => go(() => onStatus(id, 'cancelled'))}
          disabled={busy}
          title="Cancelar"
          className="rounded p-1.5 text-(--color-ink-faint) hover:bg-(--color-surface-2)"
        >
          <X size={15} />
        </button>
      )}
    </div>
  )
}
