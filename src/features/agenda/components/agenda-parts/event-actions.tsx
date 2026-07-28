'use client'

import { Check, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { ActionResult } from '@/features/agenda/types'

export function EventActions({
  id,
  status,
  onStatus,
  withLabels = false,
}: {
  id: string
  status: string
  onStatus: (
    id: string,
    status: 'pending' | 'completed' | 'cancelled',
  ) => Promise<ActionResult>
  /** En el drawer los iconos sueltos no bastan: muestra también el texto. */
  withLabels?: boolean
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function go(fn: () => Promise<ActionResult>) {
    setBusy(true)
    setError(null)
    const res = await fn()
    setBusy(false)
    if (res.error) {
      // Antes se descartaba: un fallo de RLS o de red dejaba la UI muda.
      setError(res.error)
      return
    }
    router.refresh()
  }

  const btnCls = withLabels
    ? 'btn btn-ghost btn-sm'
    : 'rounded p-1.5 text-(--color-ink-faint)'

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1">
        {status !== 'completed' && (
          <button
            onClick={() => go(() => onStatus(id, 'completed'))}
            disabled={busy}
            title="Marcar completado"
            className={`${btnCls} hover:bg-(--color-pine-soft) hover:text-pine`}
          >
            <Check size={15} />
            {withLabels && 'Marcar completado'}
          </button>
        )}
        {status !== 'cancelled' && (
          <button
            onClick={() => go(() => onStatus(id, 'cancelled'))}
            disabled={busy}
            title="Cancelar"
            className={`${btnCls} hover:bg-(--color-surface-2)`}
          >
            <X size={15} />
            {withLabels && 'Cancelar'}
          </button>
        )}
      </div>
      {error && <p className="text-sm text-(--color-rust)">{error}</p>}
    </div>
  )
}
