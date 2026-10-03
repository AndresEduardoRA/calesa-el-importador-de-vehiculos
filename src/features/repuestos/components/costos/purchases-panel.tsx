'use client'

import { useOptimistic, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  createPartPurchase,
  deletePartPurchase,
  updatePartPurchaseFields,
} from '../../actions/cost-actions'
import { totalAfterEdit, type PurchaseFieldKey } from '../../lib/cost-fields'
import type { ItemFieldValue } from '../../lib/item-fields'
import type { PartsExchangeRate } from '../../lib/money'
import type { PurchaseRow, SelectOption } from '../../types'
import { PurchasesSheet } from './purchases-sheet'

type PurchaseValues = Partial<Record<PurchaseFieldKey, ItemFieldValue>>

/**
 * Las compras de **un** vehículo y **dueño de su estado**: el valor que se ve
 * mientras se guarda, el borrado con confirmación y el alta. La usan el detalle
 * de un proyecto y cada bloque de `/repuestos/compras`; la hoja es presentacional.
 *
 *  · **Guardar una celda** es optimista (`useOptimistic`): el valor nuevo se ve
 *    al instante y, si la action falla, vuelve al de antes **con un aviso**. Gana
 *    la última.
 *  · **El total sigue a cantidad × costo unitario** mientras fuera el derivado:
 *    un total que alguien escribió a mano (lo que se pagó de verdad, con envío e
 *    impuestos) no se pisa nunca (`totalAfterEdit`).
 *  · **Borrar** pide confirmar: es plata registrada.
 */
export function PurchasesPanel({
  projectId,
  purchases,
  supplierOptions,
  itemOptions,
  canEdit,
  rate,
}: {
  projectId: string
  purchases: PurchaseRow[]
  supplierOptions: SelectOption[]
  itemOptions: SelectOption[]
  canEdit: boolean
  rate: PartsExchangeRate | null
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [, startTransition] = useTransition()
  const [optimistic, patchPurchase] = useOptimistic(
    purchases,
    (current, change: { id: string; values: PurchaseValues }) =>
      current.map((p) =>
        p.id === change.id
          ? { ...p, values: { ...p.values, ...change.values } }
          : p,
      ),
  )

  function save(
    purchaseId: string,
    key: PurchaseFieldKey,
    value: ItemFieldValue,
  ) {
    const row = optimistic.find((p) => p.id === purchaseId)
    if (!row) {
      return
    }
    const changes: PurchaseValues = { [key]: value }
    if (key === 'quantity' || key === 'unitCost') {
      const total = totalAfterEdit(
        {
          quantity: row.values.quantity,
          unitCost: row.values.unitCost,
          total: row.values.total,
        },
        {
          quantity: key === 'quantity' ? value : row.values.quantity,
          unitCost: key === 'unitCost' ? value : row.values.unitCost,
        },
      )
      if (total !== undefined) {
        changes.total = total
      }
    }
    startTransition(async () => {
      patchPurchase({ id: purchaseId, values: changes })
      const result = await updatePartPurchaseFields({
        purchaseId,
        patch: changes,
      })
      if (result.error) {
        toast.error(result.error)
        return
      }
      router.refresh()
    })
  }

  async function remove(purchaseId: string) {
    const row = purchases.find((p) => p.id === purchaseId)
    const ok = await confirm(
      `¿Borrar la compra «${String(row?.values.description ?? '')}»? Se pierde el registro de ese gasto y cambia el margen del proyecto.`,
      { title: 'Borrar compra', confirmLabel: 'Borrar' },
    )
    if (!ok) {
      return
    }
    const result = await deletePartPurchase(purchaseId)
    if (result.error) {
      toast.error(result.error)
      return
    }
    toast.success('Compra borrada.')
    router.refresh()
  }

  async function add(description: string) {
    const result = await createPartPurchase({ projectId, description })
    if (result.error) {
      toast.error(result.error)
      return false
    }
    router.refresh()
    return true
  }

  return (
    <>
      <PurchasesSheet
        purchases={optimistic}
        supplierOptions={supplierOptions}
        itemOptions={itemOptions}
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
