'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { deleteOfficeVehicle } from '@/features/catalogo/actions/office-actions'

/**
 * Eliminar en el sidebar (`AccordionSection "Acciones"`), calcando el patrón
 * inline de `DeleteVehicleButton` (USA) en vez de `useConfirm` — no hace
 * falta un `<Modal>` extra encima de un accordion. Redirige al listado de
 * Oficina (no `/vehiculos` a secas) porque es el origen correcto al que
 * volver.
 */
export function OfficeVehicleDeleteButton({
  id,
  blocked,
  reason,
}: {
  id: string
  blocked: boolean
  reason: string | null
}) {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)

  async function handleDelete() {
    setBusy(true)
    const res = await deleteOfficeVehicle(id)
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      setConfirming(false)
      return
    }
    toast.success('Vehículo eliminado')
    router.replace('/vehiculos?origen=oficina')
    router.refresh()
  }

  if (blocked) {
    return (
      <div className="space-y-1.5">
        <button
          type="button"
          disabled
          title={reason ?? undefined}
          className="btn btn-ghost btn-sm cursor-not-allowed text-(--color-rust) opacity-60"
        >
          <Trash2 size={14} /> Eliminar
        </button>
        {reason && <p className="text-xs text-(--color-rust-ink)">{reason}</p>}
      </div>
    )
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
        ¿Eliminar este vehículo? También se borrarán sus fotos. Esta acción no
        se puede deshacer.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => void handleDelete()}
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
