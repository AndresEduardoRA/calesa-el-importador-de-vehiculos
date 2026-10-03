'use client'

import { useOptimistic, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  createPartPayment,
  deletePartPayment,
  updatePartPaymentFields,
} from '../../actions/cost-actions'
import type { PaymentFieldKey } from '../../lib/cost-fields'
import type { ItemFieldValue } from '../../lib/item-fields'
import type { PartsExchangeRate } from '../../lib/money'
import type { PaymentRow } from '../../types'
import { PaymentsSheet } from './payments-sheet'

type PaymentValues = Partial<Record<PaymentFieldKey, ItemFieldValue>>

/**
 * Los pagos del cliente de un vehículo y **dueño de su estado**: el valor que se
 * ve mientras se guarda (optimista, con aviso si falla), el borrado con
 * confirmación y el alta. La hoja es presentacional.
 */
export function PaymentsPanel({
  projectId,
  payments,
  canEdit,
  rate,
}: {
  projectId: string
  payments: PaymentRow[]
  canEdit: boolean
  rate: PartsExchangeRate | null
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [, startTransition] = useTransition()
  const [optimistic, patchPayment] = useOptimistic(
    payments,
    (current, change: { id: string; values: PaymentValues }) =>
      current.map((p) =>
        p.id === change.id
          ? { ...p, values: { ...p.values, ...change.values } }
          : p,
      ),
  )

  function save(
    paymentId: string,
    key: PaymentFieldKey,
    value: ItemFieldValue,
  ) {
    const changes: PaymentValues = { [key]: value }
    startTransition(async () => {
      patchPayment({ id: paymentId, values: changes })
      const result = await updatePartPaymentFields({
        paymentId,
        patch: changes,
      })
      if (result.error) {
        toast.error(result.error)
        return
      }
      router.refresh()
    })
  }

  async function remove(paymentId: string) {
    const ok = await confirm(
      '¿Borrar este pago? Se pierde el registro de lo que pagó el cliente y cambia lo cobrado del proyecto.',
      { title: 'Borrar pago', confirmLabel: 'Borrar' },
    )
    if (!ok) {
      return
    }
    const result = await deletePartPayment(paymentId)
    if (result.error) {
      toast.error(result.error)
      return
    }
    toast.success('Pago borrado.')
    router.refresh()
  }

  async function add(payment: {
    paidOn: string | null
    amount: number
    currency: string
    notes: string | null
  }) {
    const result = await createPartPayment({ projectId, ...payment })
    if (result.error) {
      toast.error(result.error)
      return false
    }
    toast.success('Pago registrado.')
    router.refresh()
    return true
  }

  return (
    <>
      <PaymentsSheet
        payments={optimistic}
        canEdit={canEdit}
        rate={rate}
        onSave={save}
        onInvalid={(message) => toast.error(message)}
        onDelete={(id) => void remove(id)}
        onAdd={add}
      />
      {dialog}
    </>
  )
}
