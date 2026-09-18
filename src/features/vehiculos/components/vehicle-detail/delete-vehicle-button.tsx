'use client'

import { useRouter } from 'next/navigation'
import { Trash2 } from 'lucide-react'
import { useTrashConfirm } from '@/features/vehiculos/components/trash/use-trash-confirm'

/**
 * Eliminar en el sidebar (`AccordionSection "Acciones"`) de la ficha
 * completa de USA: manda a la papelera vía `useTrashConfirm`
 * (docs/papelera-vehiculos.md §11 etapa 5), el mismo flujo de bloqueos y
 * advertencias en vivo que China y Oficina. Ya no pasa por
 * `deleteVehicle`/`delete_vehicle` — esa acción y esa RPC siguen vivas para
 * sus otros llamadores (ver `@/features/vehiculos/actions/actions`), solo
 * este botón dejó de usarlas.
 */
export function DeleteVehicleButton({ id }: { id: string }) {
  const router = useRouter()
  const { requestTrash, dialog } = useTrashConfirm()

  async function handleDelete() {
    const ok = await requestTrash([{ origin: 'usa', id }])
    if (ok) {
      router.push('/vehiculos')
      router.refresh()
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
