import Link from 'next/link'
import { Lock, Ship } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import type { ActionResult } from '@/features/vehiculos/types'
import type {
  VehicleDocumentRow,
  VehicleExpenseRow,
} from '@/features/vehiculos/queries/vehicle-logistics'
import type {
  DocumentType,
  ExpenseCategory,
  VehicleState,
  VehicleStateHistory,
} from '@/types/database'
import {
  DocumentsPanel,
  ExpensesPanel,
} from '@/features/vehiculos/components/vehicle-detail'
import { VehicleStateHistoryCard } from './vehicle-state-history-card'

/**
 * Tab "Logística": timeline (vehicle_state_history, ya cargado por la página
 * — se reusa VehicleStateHistoryCard tal cual, sin duplicar la lógica que ya
 * tenía en el sidebar) + documentos + gastos. Todo carga en el bundle inicial
 * de la página (como payments/interests/reservations), no on-demand: son
 * listas acotadas por vehículo, no paginan.
 */
export function LogisticaTab({
  vehicleId,
  hasAccess,
  history,
  allStates,
  documents,
  documentTypes,
  expenses,
  expenseCategories,
  contactCompanies,
  canWriteDocuments,
  canWriteExpenses,
  activeShipment,
  onAddExpense,
  onUpdateExpense,
  onDeleteExpense,
}: {
  vehicleId: string
  hasAccess: boolean
  history: VehicleStateHistory[]
  allStates: VehicleState[]
  documents: VehicleDocumentRow[]
  documentTypes: DocumentType[]
  expenses: VehicleExpenseRow[]
  expenseCategories: ExpenseCategory[]
  contactCompanies: { id: string; name: string }[]
  canWriteDocuments: boolean
  canWriteExpenses: boolean
  activeShipment: { id: string; reference: string | null } | null
  onAddExpense: (fd: FormData) => Promise<ActionResult>
  onUpdateExpense: (expenseId: string, fd: FormData) => Promise<ActionResult>
  onDeleteExpense: (expenseId: string) => Promise<ActionResult>
}) {
  if (!hasAccess) {
    return (
      <EmptyState
        icon={<Lock size={28} />}
        title="Sin acceso a la logística de este vehículo"
        description="Solo ves el avance logístico de los vehículos vinculados a tus clientes o que registraste vos."
      />
    )
  }

  return (
    <div className="space-y-4">
      {activeShipment && (
        <Link
          href={`/logistica/embarques?open=${activeShipment.id}`}
          className="card flex items-center gap-2 p-3 text-sm hover:border-(--color-copper)"
        >
          <Ship size={15} className="shrink-0 text-(--color-copper)" />
          <span>
            Consolidado en el embarque{' '}
            <span className="font-medium">
              {activeShipment.reference ?? 'sin referencia'}
            </span>
          </span>
        </Link>
      )}
      <VehicleStateHistoryCard history={history} allStates={allStates} />
      <div className="card p-5">
        <DocumentsPanel
          vehicleId={vehicleId}
          documents={documents}
          documentTypes={documentTypes}
          canWrite={canWriteDocuments}
        />
      </div>
      <div className="card p-5">
        <ExpensesPanel
          expenses={expenses}
          expenseCategories={expenseCategories}
          contactCompanies={contactCompanies}
          canWrite={canWriteExpenses}
          onAdd={onAddExpense}
          onUpdate={onUpdateExpense}
          onDelete={onDeleteExpense}
        />
      </div>
    </div>
  )
}
