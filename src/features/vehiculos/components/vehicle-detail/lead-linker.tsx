'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Link2, Unlink } from 'lucide-react'
import { toast } from 'sonner'
import { toastError } from '@/lib/toast-error'
import { Modal } from '@/components/ui/modal'
import { useConfirm } from '@/components/ui/use-confirm'
import type { LeadSafe } from '@/types/database'
import type { ActionResult } from '@/features/vehiculos/types'

export function LeadLinker({
  leads,
  currentLeadId,
  onLink,
  onUnlink,
  canUnlink,
}: {
  leads: LeadSafe[]
  currentLeadId: string | null
  onLink: (leadId: string, notes: string | null) => Promise<ActionResult>
  onUnlink: (notes: string | null) => Promise<ActionResult>
  canUnlink: boolean
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [picking, setPicking] = useState(false)
  const { confirm, dialog } = useConfirm()

  async function link(id: string) {
    setBusy(true)
    const res = await onLink(id, null)
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Cliente vinculado')
    setPicking(false)
    router.refresh()
  }

  async function unlink() {
    if (!(await confirm('¿Desvincular este cliente del vehículo?'))) {
      return
    }
    setBusy(true)
    const res = await onUnlink(null)
    setBusy(false)
    if (res.error) {
      toastError(res.error)
      return
    }
    toast.success('Cliente desvinculado')
    router.refresh()
  }

  const current = leads.find((l) => l.id === currentLeadId)

  return (
    <div className="space-y-2">
      {dialog}
      {current ? (
        <div className="flex items-center justify-between rounded border border-(--color-line) bg-(--color-surface-2) px-3 py-2.5">
          <div>
            <p className="text-sm font-medium">{current.full_name}</p>
            <p className="text-xs text-(--color-ink-faint)">
              Cliente vinculado
            </p>
          </div>
          {canUnlink && (
            <button
              onClick={unlink}
              disabled={busy}
              className="btn btn-ghost btn-sm text-(--color-rust)"
            >
              <Unlink size={13} /> Desvincular
            </button>
          )}
        </div>
      ) : (
        <p className="text-sm text-(--color-ink-faint)">
          Sin cliente vinculado.
        </p>
      )}

      <button onClick={() => setPicking(true)} className="btn btn-ghost btn-sm">
        <Link2 size={14} /> {current ? 'Cambiar cliente' : 'Vincular cliente'}
      </button>

      <Modal
        open={picking}
        onClose={() => setPicking(false)}
        title={current ? 'Cambiar cliente' : 'Vincular cliente'}
        size="sm"
      >
        <div className="max-h-64 overflow-y-auto">
          {leads.length === 0 ? (
            <p className="px-2 py-3 text-sm text-(--color-ink-faint)">
              No tienes leads accesibles para vincular.
            </p>
          ) : (
            leads.map((l) => (
              <button
                key={l.id}
                onClick={() => link(l.id)}
                disabled={busy}
                className="flex w-full items-center justify-between rounded px-2 py-2.5 text-left text-sm hover:bg-(--color-surface-2)"
              >
                {l.full_name}
                <span className="text-xs text-(--color-ink-faint)">
                  {l.type === 'client' ? 'Cliente' : 'Prospecto'}
                </span>
              </button>
            ))
          )}
        </div>
      </Modal>
    </div>
  )
}
