'use client'

import { useMemo } from 'react'
import { Trash2 } from 'lucide-react'
import { PAYMENT_FIELDS, type PaymentFieldKey } from '../../lib/cost-fields'
import type { ItemFieldValue } from '../../lib/item-fields'
import {
  isPartCurrency,
  sumByCurrency,
  type PartsExchangeRate,
} from '../../lib/money'
import type { PaymentRow } from '../../types'
import { ItemFieldCell } from '../proyecto/item-field-cell'
import { useSheetGrid } from '../proyecto/use-sheet-grid'
import { AddPaymentForm } from './add-payment-form'
import { MoneyTotals } from './money-totals'

const HEAD_CELL =
  'px-2.5 py-2 text-left text-[10.5px] font-medium tracking-[0.08em] whitespace-nowrap uppercase'

const WIDTH: Record<PaymentFieldKey, string> = {
  paidOn: 'min-w-28',
  amount: 'min-w-32',
  currency: 'min-w-20',
  notes: 'min-w-64',
}

/**
 * La lista de los pagos del cliente de un vehículo, editable celda por celda como
 * las demás hojas, con el formulario de registrar uno al final y el total **por
 * moneda** abajo. Cada pago lleva su moneda: un pago en bolivianos no cubre un
 * precio en dólares, y no se convierte.
 *
 * Presentacional: guardar, borrar y registrar son del dueño del estado
 * (`PaymentsPanel`). Sin `parts.cost.write` todo es de sólo lectura.
 */
export function PaymentsSheet({
  payments,
  canEdit,
  rate,
  onSave,
  onInvalid,
  onDelete,
  onAdd,
}: {
  payments: readonly PaymentRow[]
  canEdit: boolean
  rate: PartsExchangeRate | null
  onSave: (
    paymentId: string,
    key: PaymentFieldKey,
    value: ItemFieldValue,
  ) => void
  onInvalid: (message: string) => void
  onDelete: (paymentId: string) => void
  onAdd: (payment: {
    paidOn: string | null
    amount: number
    currency: string
    notes: string | null
  }) => Promise<boolean>
}) {
  const { containerRef, handleKeyDown } = useSheetGrid({
    rowCount: payments.length,
    colCount: PAYMENT_FIELDS.length,
  })

  const totals = useMemo(
    () =>
      sumByCurrency(
        payments.map((p) => ({
          amount: typeof p.values.amount === 'number' ? p.values.amount : null,
          currency: isPartCurrency(p.values.currency)
            ? p.values.currency
            : 'USD',
        })),
      ),
    [payments],
  )

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label="Pagos del cliente"
      onKeyDown={handleKeyDown}
      className="card min-w-0 p-0"
    >
      {/* `relative`: el texto `sr-only` de la última columna es `absolute`; sin un ancestro
          posicionado dentro del scroll, su caja queda afuera y ensancha la PÁGINA. */}
      <div className="relative overflow-x-auto">
        <table className="w-full border-collapse text-[12.5px]">
          <thead>
            <tr className="border-b border-(--color-line) bg-(--color-paper-soft) text-(--color-ink-faint)">
              {PAYMENT_FIELDS.map((f) => (
                <th
                  key={f.key}
                  scope="col"
                  className={`${HEAD_CELL} ${WIDTH[f.key]} ${
                    f.kind === 'money' ? 'text-right' : ''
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
            {payments.map((payment, row) => (
              <tr
                key={payment.id}
                data-payment-row
                data-payment-id={payment.id}
                className="group border-b border-(--color-line)/60 hover:bg-(--color-surface-2)"
              >
                {PAYMENT_FIELDS.map((def, c) => (
                  <td
                    key={def.key}
                    className={`px-1 py-1 align-top ${WIDTH[def.key]} ${
                      def.kind === 'money' ? 'text-right' : ''
                    }`}
                  >
                    <ItemFieldCell
                      def={def}
                      value={payment.values[def.key]}
                      options={[]}
                      variant="cell"
                      editable={canEdit}
                      nav={{ row, col: c }}
                      onSave={(value) => onSave(payment.id, def.key, value)}
                      onInvalid={onInvalid}
                    />
                  </td>
                ))}
                {canEdit && (
                  <td className="w-10 px-1 py-1 align-top">
                    <button
                      type="button"
                      onClick={() => onDelete(payment.id)}
                      aria-label="Borrar el pago"
                      title="Borrar el pago"
                      className="flex h-8 w-8 items-center justify-center rounded-md text-(--color-ink-faint) outline-none hover:bg-(--color-paper-soft) hover:text-(--color-rust-ink) focus-visible:ring-2 focus-visible:ring-(--color-copper)"
                    >
                      <Trash2 size={14} aria-hidden />
                    </button>
                  </td>
                )}
              </tr>
            ))}

            {payments.length === 0 && (
              <tr>
                <td
                  colSpan={PAYMENT_FIELDS.length + (canEdit ? 1 : 0)}
                  className="px-4 py-5 text-center text-(--color-ink-soft)"
                >
                  El cliente todavía no pagó nada: un repuesto que pida «el
                  cliente pagó» no avanza hasta registrar un pago.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {canEdit && <AddPaymentForm onAdd={onAdd} onInvalid={onInvalid} />}

      <div
        data-payments-total
        className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-(--color-line) bg-(--color-paper-soft) px-3 py-2 text-[12.5px]"
      >
        <span className="text-(--color-ink-soft)">
          Cobrado al cliente, moneda por moneda
        </span>
        <MoneyTotals totals={totals} rate={rate} emptyText="Sin pagos" />
      </div>
    </div>
  )
}
