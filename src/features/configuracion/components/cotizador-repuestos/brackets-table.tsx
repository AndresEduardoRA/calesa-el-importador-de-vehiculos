'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Card } from '@/components/ui/ui'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  createPartBracket,
  deletePartBracket,
  updatePartBracket,
  type BracketPatch,
  type PartQuoteConfigResult,
} from '@/features/configuracion/actions/part-quote-config-actions'
import {
  describeBracket,
  formatAmount,
  type LogisticsBracket,
} from '@/features/configuracion/lib/part-quote-config'
import { AddBracketRow } from './add-bracket-row'
import { BracketRow } from './bracket-row'

const TH =
  'px-2 py-2 text-left text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)'

/** ¿Es el tramo más bajo de los activos de su moneda? Ése incluye su límite inferior. */
function isLowest(
  b: LogisticsBracket,
  all: readonly LogisticsBracket[],
): boolean {
  return all
    .filter((x) => x.isActive && x.currency === b.currency)
    .every((x) => x.minCost >= b.minCost)
}

/**
 * La logística por tramo de costo (`part_logistics_brackets`, §9.1). Cada tramo es
 * «más de X y hasta Y» → un monto: el límite superior PERTENECE al tramo (100 → el
 * primero; 100,01 → el siguiente). Dos tramos activos de la misma moneda no se
 * solapan: la base lo rechaza y dice con cuál choca.
 */
export function BracketsTable({
  brackets,
}: {
  brackets: readonly LogisticsBracket[]
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [busy, setBusy] = useState(false)

  /** Corre una escritura, avisa del error con el texto de la base y refresca. */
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

  async function remove(b: LogisticsBracket) {
    const ok = await confirm(
      `¿Borrar el tramo «${describeBracket(b, { lowest: isLowest(b, brackets) })}» (${formatAmount(b.amount, b.currency)})? Las cotizaciones ya guardadas conservan el valor que usaron.`,
      { title: 'Borrar tramo', confirmLabel: 'Borrar' },
    )
    if (ok) {
      await run(() => deletePartBracket(b.id))
    }
  }

  return (
    <Card className="p-6">
      <section aria-label="Logística por tramo de costo">
        <h3 className="mb-1 text-sm font-semibold">Logística por tramo</h3>
        <p className="mb-4 text-xs text-(--color-ink-faint)">
          Se suma según el <strong>costo</strong> de la línea. El límite
          superior pertenece al tramo: con «Hasta 100», un costo de 100 va al
          primer tramo y 100,01 al siguiente. Los tramos van uno a continuación
          del otro: el «Más de» de cada uno es el «Hasta» del anterior. El tramo
          más bajo incluye además su límite inferior: con «Más de 0», un costo
          de 0 (una pieza que trae el cliente) paga ese primer tramo. Cada monto
          lleva su moneda. Por encima del último tramo no hay valor por defecto.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-sm">
            <thead>
              <tr>
                <th className={TH}>Más de</th>
                <th className={TH}>Hasta (incluido)</th>
                <th className={TH}>Logística</th>
                <th className={`${TH} w-24`}>Moneda</th>
                <th className={`${TH} w-16 text-center`}>Activo</th>
                <th className={`${TH} w-10`}>
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {brackets.map((b) => (
                <BracketRow
                  key={b.id}
                  bracket={b}
                  onPatch={(patch: BracketPatch) =>
                    void run(() => updatePartBracket(b.id, patch))
                  }
                  onDelete={() => void remove(b)}
                />
              ))}
              <AddBracketRow
                brackets={brackets}
                busy={busy}
                onAdd={(input) =>
                  run(() => createPartBracket({ ...input, isActive: true }))
                }
              />
            </tbody>
          </table>
        </div>
        {brackets.length === 0 && (
          <p className="m-0 mt-3 text-xs text-(--color-ink-faint)">
            Todavía no hay tramos. Cargá el primero abajo: «Más de 0», «Hasta»
            el límite y su monto.
          </p>
        )}
      </section>
      {dialog}
    </Card>
  )
}
