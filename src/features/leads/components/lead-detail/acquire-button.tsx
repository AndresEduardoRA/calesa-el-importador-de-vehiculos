'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'
import type { ActionResult } from '@/features/leads/types'

export function AcquireButton({
  onAcquire,
}: {
  onAcquire: () => Promise<ActionResult>
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)

  async function acquire() {
    setBusy(true)
    const res = await onAcquire()
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Lead adquirido')
    router.refresh()
  }

  return (
    <button onClick={acquire} disabled={busy} className="btn btn-copper btn-sm">
      {busy && <Loader2 size={14} className="animate-spin" />} Tomar este lead
    </button>
  )
}
