'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { History, Loader2, Trash2 } from 'lucide-react'
import { useConfirm } from '@/components/ui/use-confirm'
import { clearMyVisited } from '@/features/perfil/actions/visited-actions'
import { clearVisited } from '@/lib/visited-store'

/**
 * Versión compacta de `perfil/components/clear-visited-section.tsx` para la
 * fila de controles rápidos del hub. Llama a la misma action y al mismo
 * helper de `localStorage` — no se toca `/perfil` ni ese componente (fuera
 * de alcance), así que esta fila es nueva pero su lógica no lo es.
 */
export function ClearVisitedCard() {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [clearing, setClearing] = useState(false)

  async function handleClear() {
    const ok = await confirm(
      'Se van a borrar tus marcas de "visto" (servidor y este navegador). ' +
        'No afecta lo de otros usuarios ni borra datos del negocio (leads, ' +
        'vehículos, cotizaciones…) — sólo esta ayuda de navegación.',
      { title: 'Limpiar mis vistos', confirmLabel: 'Limpiar' },
    )
    if (!ok) {
      return
    }

    setClearing(true)
    const res = await clearMyVisited()
    setClearing(false)

    if (!res.ok) {
      toast.error(res.error)
      return
    }
    clearVisited()
    toast.success('Historial de vistos limpiado')
    router.refresh()
  }

  return (
    <div className="card flex items-center gap-3 p-4">
      <div className="flex h-8.5 w-8.5 flex-none items-center justify-center rounded-[9px] bg-(--color-surface-3)">
        <History size={16} className="text-(--color-ink-soft)" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="m-0 text-[13.5px] font-medium">Mi historial de vistos</p>
        <p className="m-0 mt-0.5 text-xs text-(--color-ink-faint)">
          Borra tus marcas de «ya lo abriste». Solo las tuyas
        </p>
      </div>
      <button
        type="button"
        onClick={handleClear}
        disabled={clearing}
        className="btn btn-secondary btn-sm flex-none"
      >
        {clearing ? (
          <Loader2 size={13} className="animate-spin" />
        ) : (
          <Trash2 size={13} />
        )}
        Limpiar
      </button>
      {dialog}
    </div>
  )
}
