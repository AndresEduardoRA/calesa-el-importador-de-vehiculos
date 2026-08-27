'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Loader2, Trash2 } from 'lucide-react'
import { useConfirm } from '@/components/ui/use-confirm'
import { clearMyVisited } from '@/features/perfil/actions/visited-actions'
import { clearVisited } from '@/lib/visited-store'

/**
 * "Limpiar mis vistos": borra el historial de "visto" del usuario, en las
 * dos puntas (la fila en `visited_items` vía `clearMyVisited` y el caché de
 * `localStorage` vía `clearVisited`) — si limpia sólo una, la otra repuebla
 * el chip en la próxima marca/hidratación.
 *
 * Es personal: la RLS de `visited_items` ya es por usuario, así que esto
 * nunca toca lo de otra persona. No hay versión "para admin" — es ayuda de
 * interfaz, no un dato del negocio.
 */
export function ClearVisitedSection() {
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
    <>
      <p className="mb-4 text-sm text-(--color-ink-soft)">
        Borra las marcas de &quot;ya lo abriste&quot; que dejaste en los
        listados. No afecta a otros usuarios ni a los datos del negocio.
      </p>
      <button
        type="button"
        onClick={handleClear}
        disabled={clearing}
        className="btn btn-ghost btn-sm"
      >
        {clearing ? (
          <Loader2 size={14} className="animate-spin" />
        ) : (
          <Trash2 size={14} />
        )}
        Limpiar mis vistos
      </button>
      {dialog}
    </>
  )
}
