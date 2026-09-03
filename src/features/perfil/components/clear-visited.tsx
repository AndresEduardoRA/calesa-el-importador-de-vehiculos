'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { History, Loader2, Trash2 } from 'lucide-react'
import { useConfirm } from '@/components/ui/use-confirm'
import { clearMyVisited } from '@/features/perfil/actions/visited-actions'
import { clearVisited } from '@/lib/visited-store'

const CONFIRM_MESSAGE =
  'Se van a borrar tus marcas de "visto" (servidor y este navegador). ' +
  'No afecta lo de otros usuarios ni borra datos del negocio (leads, ' +
  'vehículos, cotizaciones…) — sólo esta ayuda de navegación.'

/**
 * "Limpiar mis vistos", en dos variantes visuales sobre la misma lógica
 * (`clearMyVisited()` + `clearVisited()`): `section` para la card de
 * `/perfil`, `compact` para la fila de controles rápidos del hub de
 * `/configuracion` — unifica lo que antes eran `ClearVisitedSection` y
 * `ClearVisitedCard`, duplicadas con la misma acción y el mismo texto.
 */
export function ClearVisited({ variant }: { variant: 'section' | 'compact' }) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [clearing, setClearing] = useState(false)

  async function handleClear() {
    const ok = await confirm(CONFIRM_MESSAGE, {
      title: 'Limpiar mis vistos',
      confirmLabel: 'Limpiar',
    })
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

  if (variant === 'compact') {
    return (
      <div className="card flex items-center gap-3 p-4">
        <div className="flex h-8.5 w-8.5 flex-none items-center justify-center rounded-[9px] bg-(--color-surface-3)">
          <History size={16} className="text-(--color-ink-soft)" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="m-0 text-[13.5px] font-medium">
            Mi historial de vistos
          </p>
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
