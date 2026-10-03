'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Card } from '@/components/ui/ui'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  createPartBoxSize,
  deletePartBoxSize,
  updatePartBoxSize,
  type BoxSizePatch,
  type PartQuoteConfigResult,
} from '@/features/configuracion/actions/part-quote-config-actions'
import {
  formatAmount,
  type BoxSize,
} from '@/features/configuracion/lib/part-quote-config'
import { AddBoxSizeRow } from './add-box-size-row'
import { BoxSizeRow } from './box-size-row'

const TH =
  'px-2 py-2 text-left text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)'

/**
 * Los tamaños de caja estándar (`part_box_sizes`, §9.1): la lista de la planilla (20,
 * 40, 50, 60, 100, 150, 200…) de donde sale la caja de una línea cuyo tipo de pieza no
 * tiene monto propio. Cada tamaño lleva su moneda; se cargan a mano, ninguna migración
 * los trae.
 */
export function BoxSizesTable({ boxSizes }: { boxSizes: readonly BoxSize[] }) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [busy, setBusy] = useState(false)

  async function run(
    fn: () => Promise<PartQuoteConfigResult>,
  ): Promise<boolean> {
    setBusy(true)
    const result = await fn()
    setBusy(false)
    if (result.error) {
      toast.error(result.error)
      return false
    }
    router.refresh()
    return true
  }

  async function remove(size: BoxSize) {
    const ok = await confirm(
      `¿Borrar el tamaño ${formatAmount(size.amount, size.currency)}? Las cotizaciones ya guardadas conservan el valor que usaron.`,
      { title: 'Borrar tamaño de caja', confirmLabel: 'Borrar' },
    )
    if (ok) {
      await run(() => deletePartBoxSize(size.id))
    }
  }

  return (
    <Card className="p-6">
      <section aria-label="Tamaños de caja estándar">
        <h3 className="mb-1 text-sm font-semibold">Tamaños de caja estándar</h3>
        <p className="mb-4 text-xs text-(--color-ink-faint)">
          La caja de una pieza sale del monto de su <strong>tipo</strong> si lo
          tiene; si no, se elige un tamaño de esta lista. Cada tamaño lleva su
          moneda: una cotización en BOB sólo ofrece los de BOB.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[22rem] text-sm">
            <thead>
              <tr>
                <th className={TH}>Tamaño</th>
                <th className={`${TH} w-24`}>Moneda</th>
                <th className={`${TH} w-16 text-center`}>Activo</th>
                <th className={`${TH} w-10`}>
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {boxSizes.map((z) => (
                <BoxSizeRow
                  key={z.id}
                  size={z}
                  onPatch={(patch: BoxSizePatch) =>
                    void run(() => updatePartBoxSize(z.id, patch))
                  }
                  onDelete={() => void remove(z)}
                />
              ))}
              <AddBoxSizeRow
                busy={busy}
                onAdd={(input) => run(() => createPartBoxSize(input))}
              />
            </tbody>
          </table>
        </div>
        {boxSizes.length === 0 && (
          <p className="m-0 mt-3 text-xs text-(--color-ink-faint)">
            Todavía no hay tamaños de caja: cargá los de la planilla.
          </p>
        )}
      </section>
      {dialog}
    </Card>
  )
}
