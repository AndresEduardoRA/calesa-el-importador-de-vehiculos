'use client'

import { useMemo } from 'react'
import { Trash2 } from 'lucide-react'
import { PURCHASE_FIELDS, type PurchaseFieldKey } from '../../lib/cost-fields'
import type { ItemFieldValue } from '../../lib/item-fields'
import {
  isPartCurrency,
  sumByCurrency,
  type PartsExchangeRate,
} from '../../lib/money'
import type { PurchaseRow, SelectOption } from '../../types'
import { ItemFieldCell } from '../proyecto/item-field-cell'
import { useSheetGrid } from '../proyecto/use-sheet-grid'
import { AddPurchaseRow } from './add-purchase-row'
import { MoneyTotals } from './money-totals'

const HEAD_CELL =
  'px-2.5 py-2 text-left text-[10.5px] font-medium tracking-[0.08em] whitespace-nowrap uppercase'

/** Ancho mínimo de cada columna, para que la hoja no baile entre páginas. */
const WIDTH: Record<PurchaseFieldKey, string> = {
  purchasedOn: 'min-w-28',
  description: 'min-w-56',
  supplier: 'min-w-40',
  quantity: 'min-w-16',
  unitCost: 'min-w-28',
  total: 'min-w-28',
  currency: 'min-w-20',
  item: 'min-w-44',
  notes: 'min-w-56',
}

/**
 * La hoja de las compras de **un** vehículo, **editable como el Excel** (la misma
 * mecánica que la de repuestos: Enter, F2 o un clic abren una celda; Tab y Enter
 * avanzan; Esc cancela; se guarda al salir de la celda), con una fila al final para
 * registrar la siguiente y el total **por moneda** abajo.
 *
 * Las celdas son las de los repuestos (`ItemFieldCell`): los números son `XCell`.
 * Cada compra lleva su moneda; el total no suma monedas distintas.
 *
 * Presentacional: guardar, borrar y agregar son del dueño del estado
 * (`PurchasesPanel`). Sin `parts.cost.write` todo es de sólo lectura.
 */
export function PurchasesSheet({
  purchases,
  supplierOptions,
  itemOptions,
  canEdit,
  rate,
  onSave,
  onInvalid,
  onDelete,
  onAdd,
}: {
  purchases: readonly PurchaseRow[]
  supplierOptions: readonly SelectOption[]
  /** Los repuestos del proyecto, para ligar una compra a uno. */
  itemOptions: readonly SelectOption[]
  canEdit: boolean
  rate: PartsExchangeRate | null
  onSave: (
    purchaseId: string,
    key: PurchaseFieldKey,
    value: ItemFieldValue,
  ) => void
  onInvalid: (message: string) => void
  onDelete: (purchaseId: string) => void
  onAdd: (description: string) => Promise<boolean>
}) {
  const { containerRef, handleKeyDown } = useSheetGrid({
    rowCount: purchases.length,
    colCount: PURCHASE_FIELDS.length,
  })

  const totals = useMemo(
    () =>
      sumByCurrency(
        purchases.map((p) => ({
          amount: typeof p.values.total === 'number' ? p.values.total : null,
          currency: isPartCurrency(p.values.currency)
            ? p.values.currency
            : 'USD',
        })),
      ),
    [purchases],
  )

  const columnCount = PURCHASE_FIELDS.length + (canEdit ? 1 : 0)

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label="Compras realizadas"
      onKeyDown={handleKeyDown}
      className="card min-w-0 p-0"
    >
      {/* `relative`: el texto `sr-only` de la última columna es `absolute`; sin un ancestro
          posicionado dentro del scroll, su caja queda afuera y ensancha la PÁGINA. */}
      <div className="relative overflow-x-auto">
        <table className="w-full border-collapse text-[12.5px]">
          <thead>
            <tr className="border-b border-(--color-line) bg-(--color-paper-soft) text-(--color-ink-faint)">
              {PURCHASE_FIELDS.map((f) => (
                <th
                  key={f.key}
                  scope="col"
                  className={`${HEAD_CELL} ${WIDTH[f.key]} ${
                    f.kind === 'money' || f.kind === 'integer'
                      ? 'text-right'
                      : ''
                  }`}
                >
                  {f.label}
                </th>
              ))}
              {canEdit && (
                <th scope="col" className="w-10 px-1 py-2">
                  <span className="sr-only">Borrar</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {purchases.map((purchase, row) => (
              <tr
                key={purchase.id}
                data-purchase-row
                data-purchase-id={purchase.id}
                className="group border-b border-(--color-line)/60 hover:bg-(--color-surface-2)"
              >
                {PURCHASE_FIELDS.map((def, c) => (
                  <td
                    key={def.key}
                    className={`px-1 py-1 align-top ${WIDTH[def.key]} ${
                      def.kind === 'money' || def.kind === 'integer'
                        ? 'text-right'
                        : ''
                    }`}
                  >
                    <ItemFieldCell
                      def={def}
                      value={purchase.values[def.key]}
                      options={
                        def.source === 'supplier'
                          ? supplierOptions
                          : def.source === 'item'
                            ? itemOptions
                            : []
                      }
                      variant="cell"
                      editable={canEdit}
                      nav={{ row, col: c }}
                      onSave={(value) => onSave(purchase.id, def.key, value)}
                      onInvalid={onInvalid}
                    />
                  </td>
                ))}
                {canEdit && (
                  <td className="w-10 px-1 py-1 align-top">
                    <button
                      type="button"
                      onClick={() => onDelete(purchase.id)}
                      aria-label={`Borrar la compra ${String(purchase.values.description)}`}
                      title="Borrar la compra"
                      className="flex h-8 w-8 items-center justify-center rounded-md text-(--color-ink-faint) outline-none hover:bg-(--color-paper-soft) hover:text-(--color-rust-ink) focus-visible:ring-2 focus-visible:ring-(--color-copper)"
                    >
                      <Trash2 size={14} aria-hidden />
                    </button>
                  </td>
                )}
              </tr>
            ))}

            {purchases.length === 0 && !canEdit && (
              <tr>
                <td
                  colSpan={columnCount}
                  className="px-4 py-6 text-center text-(--color-ink-soft)"
                >
                  Todavía no hay compras registradas.
                </td>
              </tr>
            )}

            {canEdit && (
              <AddPurchaseRow columnCount={columnCount} onAdd={onAdd} />
            )}
          </tbody>
        </table>
      </div>

      <div
        data-purchases-total
        className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-(--color-line) bg-(--color-paper-soft) px-3 py-2 text-[12.5px]"
      >
        <span className="text-(--color-ink-soft)">
          Total de compras, moneda por moneda
        </span>
        <MoneyTotals
          totals={totals}
          rate={rate}
          emptyText="Sin totales cargados"
        />
      </div>

      <p className="m-0 border-t border-(--color-line) px-2.5 py-1.5 text-[11px] text-(--color-ink-faint)">
        {canEdit
          ? 'Enter o clic para editar una celda · Tab y Enter avanzan · Esc cancela · se guarda al salir de la celda · el total sigue a cantidad × costo unitario hasta que lo escribas a mano'
          : 'Sólo lectura: registrar compras pide el permiso de registrar compras y pagos.'}
      </p>
    </div>
  )
}
