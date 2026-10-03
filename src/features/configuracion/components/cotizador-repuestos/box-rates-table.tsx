'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Card } from '@/components/ui/ui'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  createPartBoxRate,
  deletePartBoxRate,
  updatePartBoxRate,
  type BoxRatePatch,
  type PartQuoteConfigResult,
} from '@/features/configuracion/actions/part-quote-config-actions'
import {
  formatAmount,
  type BoxPartType,
  type BoxRate,
} from '@/features/configuracion/lib/part-quote-config'
import { AddBoxRateRow } from './add-box-rate-row'
import { BoxRateRow } from './box-rate-row'

const TH =
  'px-2 py-2 text-left text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)'

/**
 * El monto de la caja de cada tipo de pieza (`part_type_box_rates`, §9.1). Una caja
 * por tipo y moneda. Los tipos se editan en `/repuestos/catalogos`; acá sólo se les
 * pone caja.
 */
export function BoxRatesTable({
  boxRates,
  partTypes,
}: {
  boxRates: readonly BoxRate[]
  partTypes: readonly BoxPartType[]
}) {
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

  async function remove(r: BoxRate) {
    const ok = await confirm(
      `¿Borrar la caja de «${r.partTypeName}» (${formatAmount(r.amount, r.currency)})? Las cotizaciones ya guardadas conservan el valor que usaron.`,
      { title: 'Borrar caja', confirmLabel: 'Borrar' },
    )
    if (ok) {
      await run(() => deletePartBoxRate(r.id))
    }
  }

  return (
    <Card className="p-6">
      <section aria-label="Caja por tipo de pieza">
        <h3 className="mb-1 text-sm font-semibold">Caja por tipo de pieza</h3>
        <p className="mb-4 text-xs text-(--color-ink-faint)">
          Se suma según el <strong>tipo</strong> de la pieza. Un tipo puede
          tener su caja en USD y en BOB. Los tipos se cargan en el catálogo de
          repuestos.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[28rem] text-sm">
            <thead>
              <tr>
                <th className={TH}>Tipo de pieza</th>
                <th className={TH}>Caja</th>
                <th className={`${TH} w-24`}>Moneda</th>
                <th className={`${TH} w-10`}>
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {boxRates.map((r) => (
                <BoxRateRow
                  key={r.id}
                  rate={r}
                  onPatch={(patch: BoxRatePatch) =>
                    void run(() => updatePartBoxRate(r.id, patch))
                  }
                  onDelete={() => void remove(r)}
                />
              ))}
              <AddBoxRateRow
                partTypes={partTypes}
                boxRates={boxRates}
                busy={busy}
                onAdd={(input) => run(() => createPartBoxRate(input))}
              />
            </tbody>
          </table>
        </div>
        {partTypes.length === 0 && (
          <p className="m-0 mt-3 text-xs text-(--color-ink-faint)">
            Todavía no hay tipos de pieza: se cargan en el catálogo de
            repuestos.
          </p>
        )}
      </section>
      {dialog}
    </Card>
  )
}
