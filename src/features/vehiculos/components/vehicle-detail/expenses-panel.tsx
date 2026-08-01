'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Receipt, Plus, Pencil, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { fmtUsd, fmtDate } from '@/lib/utils'
import { useConfirm } from '@/components/ui/use-confirm'
import type { ActionResult } from '@/features/vehiculos/types'
import type { VehicleExpenseRow } from '@/features/vehiculos/queries/vehicle-logistics'
import type { ExpenseCategory } from '@/types/database'
import { ExpenseFormModal } from './expense-form-modal'

const KIND_LABEL: Record<string, string> = {
  external: 'Externo',
  internal: 'Interno',
}

function fmtAmount(amount: number, currency: string) {
  return currency === 'bob'
    ? `Bs ${amount.toLocaleString('es-BO', { minimumFractionDigits: 2 })}`
    : fmtUsd(amount)
}

export function ExpensesPanel({
  expenses,
  expenseCategories,
  contactCompanies,
  canWrite,
  onAdd,
  onUpdate,
  onDelete,
}: {
  expenses: VehicleExpenseRow[]
  expenseCategories: ExpenseCategory[]
  contactCompanies: { id: string; name: string }[]
  canWrite: boolean
  onAdd: (fd: FormData) => Promise<ActionResult>
  onUpdate: (expenseId: string, fd: FormData) => Promise<ActionResult>
  onDelete: (expenseId: string) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<VehicleExpenseRow | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const { confirm, dialog } = useConfirm()

  const totalUsd = expenses.reduce((a, e) => a + (e.amount_usd ?? 0), 0)

  function openCreate() {
    setEditing(null)
    setFormOpen(true)
  }
  function openEdit(expense: VehicleExpenseRow) {
    setEditing(expense)
    setFormOpen(true)
  }
  function closeForm() {
    setFormOpen(false)
    setEditing(null)
    router.refresh()
  }

  async function handleDelete(expenseId: string) {
    if (!(await confirm('¿Eliminar este gasto?'))) {
      return
    }
    setDeletingId(expenseId)
    const res = await onDelete(expenseId)
    setDeletingId(null)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Gasto eliminado')
    router.refresh()
  }

  return (
    <div className="space-y-4">
      {dialog}
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-semibold">
          <Receipt size={16} className="text-(--color-copper)" /> Gastos
        </h2>
        {canWrite && (
          <button onClick={openCreate} className="btn btn-ghost btn-sm">
            <Plus size={14} /> Registrar gasto
          </button>
        )}
      </div>

      {expenses.length === 0 ? (
        <p className="text-sm text-(--color-ink-faint)">
          Sin gastos registrados.
        </p>
      ) : (
        <>
          <div className="flex items-baseline gap-3">
            <span className="kicker">Total</span>
            <span className="tabular text-lg font-semibold text-(--color-copper)">
              {fmtUsd(totalUsd)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-(--color-line) text-left text-xs text-(--color-ink-faint)">
                  <th className="py-2 pr-3 font-medium">Categoría</th>
                  <th className="py-2 pr-3 font-medium">Tipo</th>
                  <th className="py-2 pr-3 font-medium">Proveedor</th>
                  <th className="py-2 pr-3 font-medium">Fecha</th>
                  <th className="py-2 pr-3 text-right font-medium">Monto</th>
                  <th className="py-2 pr-3 text-right font-medium">TC</th>
                  <th className="py-2 text-right font-medium">USD</th>
                  {canWrite && <th className="py-2 text-right font-medium" />}
                </tr>
              </thead>
              <tbody>
                {expenses.map((e) => (
                  <tr key={e.id} className="border-b border-(--color-line)/60">
                    <td className="py-2 pr-3">{e.expense_category_name}</td>
                    <td className="py-2 pr-3 text-(--color-ink-soft)">
                      {KIND_LABEL[e.kind] ?? e.kind}
                    </td>
                    <td className="py-2 pr-3 text-(--color-ink-soft)">
                      {e.contact_company_name ?? '—'}
                    </td>
                    <td className="py-2 pr-3 text-(--color-ink-soft)">
                      {fmtDate(e.expense_date)}
                    </td>
                    <td className="tabular py-2 pr-3 text-right">
                      {fmtAmount(e.amount, e.currency)}
                    </td>
                    <td className="tabular py-2 pr-3 text-right text-(--color-ink-faint)">
                      {e.currency === 'bob' && e.exchange_rate_applied
                        ? e.exchange_rate_applied.toFixed(4)
                        : '—'}
                    </td>
                    <td className="tabular py-2 text-right">
                      {e.amount_usd != null ? fmtUsd(e.amount_usd) : '—'}
                    </td>
                    {canWrite && (
                      <td className="py-2 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(e)}
                            className="btn btn-icon"
                            title="Editar"
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(e.id)}
                            disabled={deletingId === e.id}
                            className="btn btn-icon btn-icon-danger"
                            title="Eliminar"
                          >
                            {deletingId === e.id ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <Trash2 size={13} />
                            )}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {canWrite && (
        <ExpenseFormModal
          open={formOpen}
          onClose={closeForm}
          expense={editing}
          expenseCategories={expenseCategories}
          contactCompanies={contactCompanies}
          action={editing ? (fd) => onUpdate(editing.id, fd) : onAdd}
        />
      )}
    </div>
  )
}
