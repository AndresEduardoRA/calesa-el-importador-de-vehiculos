'use client'

import { useState } from 'react'
import { Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { deleteVehicle } from '@/features/cotizaciones/catalog-actions'

/**
 * Eliminar de un vehículo del catálogo China. Calco del patrón inline de
 * `OfficeVehicleDeleteButton` (confirmación en el propio botón, no
 * `useConfirm`): dos superficies lo usan — la ficha completa
 * (`ChinaVehicleHeaderActions`, al lado de Editar) y el drawer
 * (`ChinaQuickDrawer`), cada una resolviendo `blocked`/`reason`/`orphanCount`
 * a su manera (la ficha por props desde el servidor, el drawer con un fetch
 * al abrirse) y pasando su propio `onDeleted` para volver a donde corresponda.
 */
export function ChinaVehicleDeleteButton({
  id,
  blocked,
  reason,
  orphanCount,
  onDeleted,
}: {
  id: string
  blocked: boolean
  reason: string | null
  orphanCount: number
  onDeleted: () => void
}) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)

  async function handleDelete() {
    setBusy(true)
    const res = await deleteVehicle(id)
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      setConfirming(false)
      return
    }
    toast.success('Vehículo eliminado')
    onDeleted()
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
        {orphanCount > 0 &&
          ` ${orphanCount} ${orphanCount === 1 ? 'cotización quedará' : 'cotizaciones quedarán'} sin vehículo.`}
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
