'use client'

import { useRouter } from 'next/navigation'
import { Trash2 } from 'lucide-react'
import { useTrashConfirm } from '@/features/vehiculos/components/trash/use-trash-confirm'

/**
 * Eliminar en el sidebar (`AccordionSection "Acciones"`) de la ficha
 * completa de Oficina: manda a la papelera vía `useTrashConfirm`
 * (`docs/DECISIONES.md` › «Vehículos, catálogo y papelera» etapa 5), que pide `trash_preview` al
 * hacer click y muestra bloqueos/advertencias reales antes de confirmar.
 * Redirige al listado de Oficina (no `/vehiculos` a secas) porque es el
 * origen correcto al que volver.
 */
export function OfficeVehicleDeleteButton({ id }: { id: string }) {
  const router = useRouter()
  const { requestTrash, dialog } = useTrashConfirm()

  async function handleDelete() {
    const ok = await requestTrash([{ origin: 'oficina', id }])
    if (ok) {
      router.replace('/vehiculos?origen=oficina')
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
