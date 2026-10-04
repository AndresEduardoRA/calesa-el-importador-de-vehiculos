'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useConfirm } from '@/components/ui/use-confirm'
import { deleteChinaUnit } from '../../actions/unit-actions'

/**
 * Borrar una unidad que no se movió (docs/flujos-por-origen.md §2.5): se ofrece sólo con
 * `china.unit.write` y sólo si el historial es el de su alta; si no, la unidad sigue su flujo hasta
 * una fase final. La base lo vuelve a exigir (`delete_china_unit`) y, si la rechaza, su motivo se
 * muestra. Borrarla le devuelve su lugar a la venta. Al borrar vuelve a la hoja.
 */
export function UnitDeleteButton({
  unitId,
  returnHref,
}: {
  unitId: string
  returnHref: string
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [pending, startTransition] = useTransition()

  async function handle() {
    const ok = await confirm(
      'Se borra la unidad y su transporte, y la venta recupera su lugar para crearla de nuevo. No se puede deshacer.',
      { title: 'Borrar la unidad', confirmLabel: 'Borrar' },
    )
    if (!ok) {
      return
    }
    startTransition(async () => {
      const res = await deleteChinaUnit(unitId)
      if ('error' in res) {
        toast.error(res.error)
        return
      }
      toast.success('Unidad borrada')
      router.push(returnHref)
      router.refresh()
    })
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void handle()}
        disabled={pending}
        className="btn btn-ghost btn-sm text-(--color-rust-ink)"
      >
        <Trash2 size={14} /> Borrar la unidad
      </button>
      {dialog}
    </>
  )
}
