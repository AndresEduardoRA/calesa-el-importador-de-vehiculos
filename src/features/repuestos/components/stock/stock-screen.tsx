'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { StatePill } from '@/components/ui/ui'
import { fmtDate } from '@/lib/dates'
import { moveStockItem } from '../../actions/stock-actions'
import { formatTotals } from '../../lib/money'
import { formatMoney } from '../../lib/item-format'
import { EMPTY_STOCK_MOVE } from '../../lib/stock'
import type { StockRow } from '../../types'
import { MoveStockModal } from './move-stock-modal'

type Way = 'reassign' | 'sale'

const HEAD_CELL =
  'px-2.5 py-2 text-left text-[10.5px] font-medium tracking-[0.08em] whitespace-nowrap uppercase'

/**
 * Los sobrantes (`/repuestos/stock`): una fila por repuesto en stock, con el
 * proyecto del que sale, desde cuándo y por qué, y —**sólo con `parts.cost.read`**—
 * lo que costaron las compras ligadas a él.
 *
 * Las salidas, con `parts.project.write`: **Reasignar** a otro proyecto y **Vender
 * suelto** (a una venta suelta, con su cliente y su precio) abren el mismo modal;
 * **Devolver a su proyecto** saca el repuesto del stock sin moverlo (por si se
 * pasó por error). Dueño del estado del modal; la tabla es presentacional.
 *
 * La tabla se desplaza dentro de su contenedor, nunca la página (A 390 px).
 */
export function StockScreen({
  rows,
  canEdit,
  costsShown,
}: {
  rows: StockRow[]
  canEdit: boolean
  costsShown: boolean
}) {
  const router = useRouter()
  const [modal, setModal] = useState<{ row: StockRow; way: Way } | null>(null)
  const [pending, startTransition] = useTransition()

  function giveBack(row: StockRow) {
    startTransition(async () => {
      const res = await moveStockItem({
        itemId: row.itemId,
        expectedProjectId: row.projectId,
        form: { ...EMPTY_STOCK_MOVE, targetProjectId: row.projectId },
      })
      if (res.error) {
        toast.error(res.error)
        if (res.conflict) {
          router.refresh()
        }
        return
      }
      toast.success('El repuesto volvió a su proyecto.')
      router.refresh()
    })
  }

  return (
    <>
      <div
        role="region"
        aria-label="Repuestos en stock"
        className="card min-w-0 p-0"
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[12.5px]">
            <thead>
              <tr className="border-b border-(--color-line) bg-(--color-paper-soft) text-(--color-ink-faint)">
                <th scope="col" className={`${HEAD_CELL} min-w-48`}>
                  Repuesto
                </th>
                <th scope="col" className={`${HEAD_CELL} min-w-48`}>
                  Sale de
                </th>
                <th scope="col" className={HEAD_CELL}>
                  Desde
                </th>
                <th scope="col" className={`${HEAD_CELL} min-w-48`}>
                  Por qué
                </th>
                <th scope="col" className={`${HEAD_CELL} text-right`}>
                  Precio
                </th>
                {costsShown && (
                  <th scope="col" className={`${HEAD_CELL} text-right`}>
                    Costo ligado
                  </th>
                )}
                {canEdit && (
                  // `relative`: el texto `sr-only` es `absolute` y, sin un ancestro
                  // posicionado dentro del scroll, su caja escapa del recorte y
                  // ensancha el documento (lo midió el e2e a 390 px, como en B7).
                  <th scope="col" className={`${HEAD_CELL} relative`}>
                    <span className="sr-only">Salidas</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.itemId}
                  data-stock-row
                  data-item-id={row.itemId}
                  className="border-b border-(--color-line)/60 align-top hover:bg-(--color-surface-2)"
                >
                  <td className="px-2.5 py-2">
                    <Link
                      href={`/repuestos/proyectos/${row.projectId}?item=${row.itemId}`}
                      className="font-medium text-(--color-ink) underline-offset-2 hover:text-(--color-copper) hover:underline"
                    >
                      {row.description}
                    </Link>
                    <div className="mt-1">
                      <StatePill name={row.stateName} color={row.stateColor} />
                    </div>
                  </td>
                  <td className="px-2.5 py-2">
                    <Link
                      href={`/repuestos/proyectos/${row.projectId}`}
                      className="text-(--color-ink) underline-offset-2 hover:text-(--color-copper) hover:underline"
                    >
                      {row.projectLabel}
                    </Link>
                    <div className="text-[12px] text-(--color-ink-faint)">
                      Cliente: {row.clientName}
                      {row.projectClosed && ' · proyecto cerrado'}
                    </div>
                  </td>
                  <td className="tabular px-2.5 py-2 whitespace-nowrap">
                    {fmtDate(row.surplusAt)}
                  </td>
                  <td
                    data-surplus-note
                    className="px-2.5 py-2 whitespace-pre-wrap text-(--color-ink-soft)"
                  >
                    {row.surplusNote}
                  </td>
                  <td className="tabular px-2.5 py-2 text-right whitespace-nowrap">
                    {row.price == null ? (
                      <span className="text-(--color-ink-faint)">—</span>
                    ) : (
                      `${row.priceCurrency} ${formatMoney(row.price)}`
                    )}
                  </td>
                  {costsShown && (
                    <td
                      data-linked-cost
                      className="tabular px-2.5 py-2 text-right whitespace-nowrap"
                    >
                      {(row.linkedCost && formatTotals(row.linkedCost)) ?? (
                        <span className="text-(--color-ink-faint)">
                          Sin compras
                        </span>
                      )}
                    </td>
                  )}
                  {canEdit && (
                    <td className="px-2.5 py-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => setModal({ row, way: 'reassign' })}
                          className="btn btn-sm"
                        >
                          Reasignar
                        </button>
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => setModal({ row, way: 'sale' })}
                          className="btn btn-copper btn-sm"
                        >
                          Vender suelto
                        </button>
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => giveBack(row)}
                          title="Sacarlo del stock sin moverlo: vuelve a la hoja de su proyecto"
                          className="btn btn-ghost btn-sm"
                        >
                          <Undo2 size={13} aria-hidden /> Devolver
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <MoveStockModal
        row={modal?.row ?? null}
        initialWay={modal?.way ?? 'reassign'}
        onClose={() => setModal(null)}
      />
    </>
  )
}
