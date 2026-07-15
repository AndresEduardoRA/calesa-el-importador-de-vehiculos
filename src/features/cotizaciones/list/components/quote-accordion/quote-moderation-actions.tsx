'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Loader2, ShieldX, RotateCcw } from 'lucide-react'
import {
  invalidateQuote,
  reactivateQuote,
} from '@/features/cotizaciones/actions'

/** Controles admin/owner para invalidar/reactivar una cotización (RPC set_quote_status). */
export function QuoteModerationActions({
  quoteId,
  status,
  canManage,
}: {
  quoteId: string
  status: string
  canManage: boolean
}) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)

  if (!canManage) {
    return null
  }

  async function run(action: 'invalidate' | 'reactivate') {
    setSaving(true)
    const res =
      action === 'invalidate'
        ? await invalidateQuote(quoteId)
        : await reactivateQuote(quoteId)
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(
      action === 'invalidate'
        ? 'Cotización invalidada'
        : 'Cotización reactivada',
    )
    router.refresh()
  }

  return (
    <div className="mt-3 flex gap-2">
      {status !== 'invalid' && (
        <button
          type="button"
          onClick={() => run('invalidate')}
          disabled={saving}
          className="btn btn-ghost btn-sm"
        >
          {saving ? (
            <Loader2 size={13} className="animate-spin" />
          ) : (
            <ShieldX size={13} />
          )}
          Invalidar
        </button>
      )}
      {status === 'invalid' && (
        <button
          type="button"
          onClick={() => run('reactivate')}
          disabled={saving}
          className="btn btn-ghost btn-sm"
        >
          {saving ? (
            <Loader2 size={13} className="animate-spin" />
          ) : (
            <RotateCcw size={13} />
          )}
          Reactivar
        </button>
      )}
    </div>
  )
}
