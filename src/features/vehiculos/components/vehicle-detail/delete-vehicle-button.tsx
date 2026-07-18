'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { ActionResult } from '@/features/vehiculos/types'

export function DeleteVehicleButton({
  onDelete,
}: {
  onDelete: () => Promise<ActionResult>
}) {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)

  async function handleDelete() {
    setBusy(true)
    const res = await onDelete()
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      setConfirming(false)
      return
    }
    toast.success('Vehículo eliminado')
    router.push('/vehiculos')
    router.refresh()
  }

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="btn btn-ghost btn-sm text-(--color-rust)"
      >
        <Trash2 size={14} /> Eliminar
      </button>
    )
  }

  return (
    <div className="space-y-2 rounded border border-(--color-rust)/40 bg-(--color-rust)/5 p-3">
      <p className="text-sm font-medium text-(--color-rust)">
        ¿Eliminar este vehículo? Esta acción no se puede deshacer.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={handleDelete}
          disabled={busy}
          className="btn btn-sm"
          style={{ background: 'var(--color-rust)', color: '#fff' }}
        >
          {busy && <Loader2 size={13} className="animate-spin" />} Confirmar
          eliminación
        </button>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          className="btn btn-ghost btn-sm"
        >
          Cancelar
        </button>
      </div>
    </div>
  )
}
