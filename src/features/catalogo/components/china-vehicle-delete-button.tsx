'use client'

import { Trash2 } from 'lucide-react'
import { useTrashConfirm } from '@/features/vehiculos/components/trash/use-trash-confirm'

/**
 * Eliminar de un vehículo del catálogo China: manda a la papelera
 * (`docs/DECISIONES.md` › «Vehículos, catálogo y papelera» etapa 5) vía `useTrashConfirm`, que pide
 * `trash_preview` al hacer click y muestra bloqueos/advertencias reales
 * antes de confirmar — ya no hay un gate precalculado en el servidor. Dos
 * superficies lo usan — la ficha completa (`ChinaVehicleHeaderActions`) y el
 * drawer (`ChinaQuickDrawer`) — cada una pasando su propio `onDeleted` para
 * volver a donde corresponda.
 */
export function ChinaVehicleDeleteButton({
  id,
  onDeleted,
}: {
  id: string
  onDeleted: () => void
}) {
  const { requestTrash, dialog } = useTrashConfirm()

  async function handleDelete() {
    const ok = await requestTrash([{ origin: 'china', id }])
    if (ok) {
      onDeleted()
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void handleDelete()}
        className="btn btn-ghost btn-sm text-(--color-rust)"
      >
        <Trash2 size={14} /> Eliminar
      </button>
      {dialog}
    </>
  )
}
