import Link from 'next/link'
import { FileStack, Lock, Ship } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import type { ActionResult } from '@/features/vehiculos/types'
import type {
  VehicleDocumentRequirement,
  VehicleDocumentRow,
  VehicleExpenseRow,
} from '@/features/vehiculos/queries/vehicle-logistics'
import type { VehicleMargin } from '@/features/vehiculos/queries/vehicle-margin'
import type {
  DocumentType,
  ExpenseCategory,
  VehicleState,
  VehicleStateHistory,
} from '@/types/database'
import type { LogisticsStep } from '@/features/logistica/lib/stepper-status'
import { VehicleStateHistoryCard } from '@/features/vehiculos/components/vehicle-detail-sections/vehicle-state-history-card'
import { LogisticsStepper } from '@/features/logistica/components'
import { DocumentChecklistPanel } from './document-checklist'
import { DocumentHistoryPanel } from './document-history-panel'
import { ExpensesPanel } from './expenses-panel'
import { MarginCard } from './margin-card'

/**
 * Cuerpo del detalle logístico de un vehículo: `LogisticsStepper` (los 12
 * pasos de la cadena, presentacional) + timeline (`vehicle_state_history` —
 * se reusa `VehicleStateHistoryCard` tal cual, debajo del stepper) +
 * embarque/declaración activos + margen real + documentos + gastos. Todo carga
 * en el bundle inicial de la página, no on-demand: son listas acotadas por
 * vehículo, no paginan.
 *
 * Era `LogisticaTab`, la cuarta tab de `/vehiculos/{id}`. Cuando ese detalle se
 * mudó a su propia página (`/logistica/vehiculo/{id}`) dejó de ser una tab, así
 * que se renombró y se movió junto a los paneles que compone
 * (`DocumentChecklistPanel`, `DocumentHistoryPanel` — antes `DocumentsPanel`,
 * dividido en F4 del rediseño de logística —, `ExpensesPanel`, `MarginCard`),
 * que ya vivían acá.
 *
 * Sigue en `features/vehiculos` y no en `features/logistica` aunque solo lo use
 * una página de logística: la dirección de dependencia entre las dos features
 * es `vehiculos → logistica`, nunca al revés (ver README de `logistica`), y lo
 * que es *por vehículo* es de `vehiculos` por diseño.
 *
 * Quién lo ve lo decide la página según la **perspectiva** activa (no el rol
 * real); qué puede escribir, los flags de `getLogisticsPermissions()` que bajan
 * por props. `hasAccess` es otra cosa: es el alcance por vehículo
 * (`can_access_vehicle_logistics`), no el permiso del usuario.
 */
export function VehicleLogisticsDetail({
  vehicleId,
  hasAccess,
  history,
  allStates,
  currentState,
  steps,
  documents,
  documentTypes,
  requirementsByState,
  expenses,
  expenseCategories,
  contactCompanies,
  canWriteDocuments,
  canWriteExpenses,
  activeShipment,
  activeCustomsDeclaration,
  margin,
  onAddExpense,
  onUpdateExpense,
  onDeleteExpense,
}: {
  vehicleId: string
  hasAccess: boolean
  history: VehicleStateHistory[]
  allStates: VehicleState[]
  currentState: VehicleState | null
  steps: LogisticsStep[]
  documents: VehicleDocumentRow[]
  documentTypes: DocumentType[]
  requirementsByState: Record<string, VehicleDocumentRequirement[]>
  expenses: VehicleExpenseRow[]
  expenseCategories: ExpenseCategory[]
  contactCompanies: { id: string; name: string }[]
  canWriteDocuments: boolean
  canWriteExpenses: boolean
  activeShipment: { id: string; reference: string | null } | null
  activeCustomsDeclaration: { id: string; duiNumber: string | null } | null
  /** `null` si `canReadMargin` es falso o la función no devolvió datos —
   *  en ambos casos el bloque no se muestra (no hay estado de error propio,
   *  ver `getVehicleMargin`). */
  margin: VehicleMargin | null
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
      {activeCustomsDeclaration && (
        <Link
          href={`/logistica/nacionalizacion?open=${activeCustomsDeclaration.id}`}
          className="card flex items-center gap-2 p-3 text-sm hover:border-(--color-copper)"
        >
          <FileStack size={15} className="shrink-0 text-(--color-copper)" />
          <span>
            Amparado por la declaración{' '}
            <span className="font-medium">
              {activeCustomsDeclaration.duiNumber ?? 'sin número de DUI'}
            </span>
          </span>
        </Link>
      )}
      <LogisticsStepper steps={steps} />
      <VehicleStateHistoryCard history={history} allStates={allStates} />
      {margin && (
        <div className="card p-5">
          <MarginCard margin={margin} />
        </div>
      )}
      <div className="card p-5">
        <DocumentChecklistPanel
          vehicleId={vehicleId}
          documents={documents}
          requirementsByState={requirementsByState}
          steps={steps}
          currentState={currentState}
          canWrite={canWriteDocuments}
        />
      </div>
      <div className="card p-5">
        <DocumentHistoryPanel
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
