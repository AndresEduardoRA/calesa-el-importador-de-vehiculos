import { Lock } from 'lucide-react'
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
import { approvedDocumentTypeIds } from '@/features/logistica/lib/document-progress'
import type { LogisticsStep } from '@/features/logistica/lib/stepper-status'
import type { TaxDueLabel } from '@/features/logistica/lib/tax-payment'
import {
  chainStanding,
  journeyElapsedDays,
  remainingSteps,
  splitPhaseRequirements,
} from '@/features/logistica/lib/vehicle-journey'
import { LogisticsStepper } from '@/features/logistica/components/stepper'
import {
  BelongsToCard,
  PhaseBeforeCard,
  PhaseHeaderRow,
  PhaseNextCard,
  PhaseNowCard,
  RetiredPhaseNotice,
  VehicleQuickLinks,
  type PhaseSpendRow,
} from '@/features/logistica/components/vehicle-page'
import { VehicleStateHistoryCard } from '@/features/vehiculos/components/vehicle-detail-sections/vehicle-state-history-card'
import { DocumentChecklistPanel } from './document-checklist'
import { DocumentHistoryPanel } from './document-history-panel'
import { ExpensesPanel } from './expenses-panel'
import { MarginCard } from './margin-card'

/**
 * Cuerpo del detalle logístico de un vehículo, en la forma que pide el screen 4
 * del rediseño: **el recorrido horizontal de 12 nodos arriba**, y debajo dos
 * columnas cuya primera lectura son las tarjetas `Antes` · `Ahora` · `Después`.
 *
 * Lo que cambió respecto de la versión anterior no es la información, es el
 * orden de las preguntas. Antes esto era el inventario completo de todo lo que
 * existe para el vehículo —12 acordeones, el historial, el margen, el checklist
 * entero, los gastos— y "¿qué falta hoy?" había que armarla a mano leyendo
 * cuatro paneles. Ahora esa respuesta es lo primero, y el inventario queda
 * abajo, intacto: `DocumentChecklistPanel`, `DocumentHistoryPanel`,
 * `ExpensesPanel` y `VehicleStateHistoryCard` se conservan tal cual.
 *
 * **Deriva presentación, no datos.** Todo lo que calcula sale de
 * `lib/vehicle-journey` (puro, con test) sobre lo que `getVehicleFlow` ya
 * trajo: ni una query nueva, ni un `.in()` sin cota. El único dato agregado es
 * el promedio por fase, que la página pide una vez a una vista pre-agregada.
 *
 * Sigue en `features/vehiculos` y no en `features/logistica` aunque solo lo use
 * una página de logística: lo que es *por vehículo* es de `vehiculos` por
 * diseño, y `deriveLogisticsSteps`, el stepper y las tarjetas se importan desde
 * `logistica`, que es la dirección permitida.
 *
 * Quién lo ve lo decide la página según la **perspectiva** activa; qué puede
 * escribir, los flags de `getLogisticsPermissions()` que bajan por props.
 * `hasAccess` es otra cosa: es el alcance por vehículo
 * (`can_access_vehicle_logistics`), no el permiso del usuario.
 */
export function VehicleLogisticsDetail({
  vehicleId,
  hasAccess,
  history,
  allStates,
  currentState,
  stateEnteredAt,
  daysInState,
  avgDaysInCurrentPhase,
  steps,
  targets,
  blockedReasons,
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
  customsTaxDue,
  margin,
  relationsAnchor,
  relations,
  onAddExpense,
  onUpdateExpense,
  onDeleteExpense,
}: {
  vehicleId: string
  hasAccess: boolean
  history: VehicleStateHistory[]
  allStates: VehicleState[]
  currentState: VehicleState | null
  /** `changed_at` de la entrada al estado actual. `null` si nunca se registró. */
  stateEnteredAt: string | null
  daysInState: number | null
  /** Promedio de estadías cerradas de la fase actual. `null` = sin datos. */
  avgDaysInCurrentPhase: number | null
  steps: LogisticsStep[]
  targets: VehicleState[]
  blockedReasons: Record<string, string>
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
  /** Plazo de tributos de esa declaración, ya redactado por `taxDueLabel()` en
   *  el servidor. `null` cuando no hay declaración activa. */
  customsTaxDue: TaxDueLabel | null
  /** `null` si `canReadMargin` es falso o la función no devolvió datos. */
  margin: VehicleMargin | null
  /** Id del ancla de la sección Relaciones, para la fila `Cliente`. */
  relationsAnchor: string
  /** La sub-vista de Relaciones, ya montada por la página (es cliente). */
  relations: React.ReactNode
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

  const standing = chainStanding(currentState)
  const boardStateIds = new Set(steps.map((s) => s.state.id))
  const elapsedDays = journeyElapsedDays(history, boardStateIds)
  const remaining = remainingSteps(steps)

  const approvedTypeIds = approvedDocumentTypeIds(documents)
  const split = splitPhaseRequirements({
    requirements: currentState
      ? (requirementsByState[currentState.id] ?? [])
      : [],
    approvedTypeIds,
  })

  // La fase completa inmediatamente anterior a la actual en el orden de la
  // cadena. Se busca hacia atrás desde la actual y no "la última del historial"
  // porque un vehículo puede haber retrocedido: lo que `Antes` cuenta es de
  // dónde viene en la cadena, no cuál fue el último movimiento.
  const currentIndex = steps.findIndex((s) => s.status === 'en_curso')
  const previousStep =
    currentIndex > 0
      ? (steps
          .slice(0, currentIndex)
          .reverse()
          .find((s) => s.status === 'completo') ?? null)
      : null

  // Gasto agregado por categoría — `vehicle_expenses` no tiene `state_id`, así
  // que por fase no se puede sin inventar (ver `PhaseBeforeCard`).
  const spendByCategory = new Map<string, number>()
  for (const expense of expenses) {
    spendByCategory.set(
      expense.expense_category_name,
      (spendByCategory.get(expense.expense_category_name) ?? 0) +
        (expense.amount_usd ?? 0),
    )
  }
  const spend: PhaseSpendRow[] = [...spendByCategory]
    .map(([expense_category_name, amount_usd]) => ({
      expense_category_name,
      amount_usd,
    }))
    .sort((a, b) => (b.amount_usd ?? 0) - (a.amount_usd ?? 0))

  const expensesTotalUsd = expenses.reduce(
    (sum, e) => sum + (e.amount_usd ?? 0),
    0,
  )

  return (
    <div className="space-y-4">
      <RetiredPhaseNotice
        standing={standing}
        currentState={currentState}
        daysInState={daysInState}
        totalSteps={steps.length}
      />

      <LogisticsStepper
        steps={steps}
        daysInCurrentPhase={daysInState}
        elapsedDays={elapsedDays}
        remaining={remaining}
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-4">
          <PhaseHeaderRow
            currentState={currentState}
            daysInState={daysInState}
            avgDays={avgDaysInCurrentPhase}
            blockingCount={split.blocking.length}
            expectedCount={split.expected.length}
          />

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <PhaseBeforeCard
              previousStep={previousStep}
              enteredAt={stateEnteredAt}
              spend={spend}
            />
            <PhaseNowCard
              vehicleId={vehicleId}
              phaseName={currentState?.name ?? null}
              split={split}
              documents={documents}
              canWrite={canWriteDocuments}
              isInChain={standing === 'in_chain'}
            />
            <PhaseNextCard targets={targets} blockedReasons={blockedReasons} />
          </div>

          <VehicleStateHistoryCard history={history} allStates={allStates} />

          <VehicleQuickLinks
            vehicleId={vehicleId}
            currentState={currentState}
            documentsCount={documents.length}
            expensesTotalUsd={expensesTotalUsd}
          />
        </div>

        <div className="min-w-0 space-y-4">
          <BelongsToCard
            activeShipment={activeShipment}
            activeCustomsDeclaration={activeCustomsDeclaration}
            customsTaxDue={customsTaxDue}
            relationsAnchor={`#${relationsAnchor}`}
          />
          {margin && (
            <div className="card p-5">
              <MarginCard margin={margin} />
            </div>
          )}
        </div>
      </div>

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
      <div id="gastos-panel" className="card p-5">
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

      <section id={relationsAnchor} className="card p-5">
        {relations}
      </section>
    </div>
  )
}
