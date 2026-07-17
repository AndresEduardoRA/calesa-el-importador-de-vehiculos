'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Loader2, Trash2 } from 'lucide-react'
import type { ActionResult } from '@/features/leads/types'

export function DeleteFollowUpButton({
  onDelete,
}: {
  onDelete: () => Promise<ActionResult>
}) {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)

  async function confirm() {
    setBusy(true)
    const res = await onDelete()
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Seguimiento eliminado')
    setConfirming(false)
    router.refresh()
  }

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="text-(--color-ink-faint) hover:text-(--color-rust)"
        title="Eliminar seguimiento"
      >
        <Trash2 size={13} />
      </button>
    )
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs">
      <button
        type="button"
        onClick={confirm}
        disabled={busy}
        className="rounded bg-(--color-rust) px-2 py-0.5 text-white hover:opacity-90 disabled:opacity-60"
      >
        {busy ? (
          <Loader2 size={11} className="inline animate-spin" />
        ) : (
          'Eliminar'
        )}
      </button>
      <button
        type="button"
        onClick={() => setConfirming(false)}
        className="rounded px-2 py-0.5 text-(--color-ink-soft) hover:underline"
      >
        Cancelar
      </button>
    </span>
  )
}
