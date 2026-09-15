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
import { nextBoardPhase } from '@/features/logistica/lib/next-phase'
import { buildPhaseRailColumns } from '@/features/logistica/lib/phase-rail'
import { buildDecisionCard } from '@/features/logistica/lib/decision-card'
import type { LogisticsStep } from '@/features/logistica/lib/stepper-status'
import type { TaxDueLabel } from '@/features/logistica/lib/tax-payment'
import type { PhaseDurationRow } from '@/features/logistica/queries/logistics-metrics'
import {
  chainStanding,
  journeyElapsedDays,
  remainingSteps,
} from '@/features/logistica/lib/vehicle-journey'
import { LogisticsStepper } from '@/features/logistica/components/stepper'
import {
  BelongsToCard,
  DecisionCard,
  PhaseRail,
  RetiredPhaseNotice,
  VehicleQuickLinks,
} from '@/features/logistica/components/vehicle-page'
import { VehicleStateHistoryCard } from '@/features/vehiculos/components/vehicle-detail-sections/vehicle-state-history-card'
import { DocumentChecklistPanel } from './document-checklist'
import { DocumentHistoryPanel } from './document-history-panel'
import { ExpensesPanel } from './expenses-panel'
import { MarginCard } from './margin-card'

/**
 * Cuerpo del detalle logístico de un vehículo, opción `1a` del rediseño de
 * `docs/rediseno/detalle-vehiculo.md` — **este commit cubre escritorio
 * (`≥lg`): identidad (sin cambios), riel de 3 fases y tarjeta de decisión.**
 * Los cuatro cajones y el paso guiado son commits posteriores; hasta que
 * existan, el resto de la pantalla (recorrido de 12 nodos, checklist,
 * gastos, margen, historial, relaciones) sigue viviendo tal cual, debajo.
 *
 * **Los bloqueantes son los de la fase DESTINO, no la actual** — es la causa
 * de la confusión que el rediseño corrige: `PhaseNowCard` (retirada en este
 * commit) mostraba los requisitos de la fase actual y decía "es lo que frena
 * la salida", que no era cierto: `change_vehicle_state()` valida los
 * requisitos de la fase a la que se entra, nunca los de la que se deja. El
 * riel y la tarjeta de decisión resuelven el destino con `nextBoardPhase()`
 * —el mismo camino feliz que usa `logistics_chain_summary()` en SQL— y
 * parten sus requisitos con `buildDecisionCard`, que reusa
 * `splitPhaseRequirements` (el mismo predicado que ya armaba
 * `missingRequirementsByState` en `vehicle-logistics.ts`): ninguna regla
 * nueva, la misma que ya alimentaba `StateChanger`.
 *
 * **Deriva presentación, no datos.** Todo lo que calcula sale de
 * `lib/vehicle-journey`, `lib/phase-rail` y `lib/decision-card` (puro, con
 * test) sobre lo que `getVehicleFlow` ya trajo: ni una query nueva, ni un
 * `.in()` sin cota. El promedio por fase y las transiciones los pide la
 * página una vez (una vista pre-agregada y `vehicle_state_transitions`,
 * respectivamente) y bajan enteros por props.
 *
 * Sigue en `features/vehiculos` y no en `features/logistica` aunque solo lo use
 * una página de logística: lo que es *por vehículo* es de `vehiculos` por
 * diseño, y `deriveLogisticsSteps`, el stepper y las tarjetas se importan desde
 * `logistica`, que es la dirección permitida.
 *
 * Quién lo ve lo decide la página según la **perspectiva** activa; qué puede
 * escribir, los flags de `getLogisticsPermissions()` que bajan por props.
 * `hasAccess` es otra cosa: es el alcance por vehículo
 * (`can_access_vehicle_logistics`), no el permiso del usuario — y sigue
 * cortando ANTES de esta lógica: sin acceso, ni el riel ni la tarjeta de
 * decisión llegan a montarse.
 */
export function VehicleLogisticsDetail({
  vehicleId,
  hasAccess,
  history,
  allStates,
  currentState,
  daysInState,
  phaseDurations,
  transitionsFrom,
  steps,
  targets,
  blockedReasons,
  onChangeState,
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
  daysInState: number | null
  /** Promedios de estadías cerradas, una fila por fase (vista pre-agregada,
   *  ver `getAvgDaysByPhase()`). Entero, no un solo número: el riel necesita
   *  el de la fase actual, y a futuro puede necesitar el de otras. */
  phaseDurations: PhaseDurationRow[]
  /** stateId origen -> Set de stateId destino con transición configurada.
   *  Alimenta `nextBoardPhase()` para elegir el destino del camino feliz. */
  transitionsFrom: Map<string, Set<string>>
  steps: LogisticsStep[]
  targets: VehicleState[]
  blockedReasons: Record<string, string>
  /** El mismo `changeVehicleStatePhase` que ya usa el `StateChanger` de la
   *  cabecera — la tarjeta de decisión monta OTRA instancia del mismo
   *  componente, no una acción distinta. */
  onChangeState: (
    toStateId: string,
    note: string | null,
  ) => Promise<{ ok?: boolean; error?: string }>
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

  // El destino del camino feliz — UNA sola vez, para que el riel y la
  // tarjeta de decisión no puedan nombrar fases distintas para el mismo
  // vehículo. Mismo criterio que `logistics_chain_summary()` en SQL.
  const nextState = currentState
    ? nextBoardPhase(
        currentState.id,
        steps.map((s) => s.state),
        transitionsFrom,
      )
    : null

  const decision = buildDecisionCard({
    target: nextState,
    requirementsByDestination: nextState
      ? (requirementsByState[nextState.id] ?? [])
      : [],
    approvedTypeIds,
  })

  const avgDaysInCurrentPhase = currentState
    ? (phaseDurations.find((row) => row.stateId === currentState.id)?.avgDays ??
      null)
    : null

  const railColumns = buildPhaseRailColumns({
    steps,
    currentState,
    nextState,
    daysInState,
    avgDaysInCurrentPhase,
    // Mismo número que ya partió `buildDecisionCard` arriba: ninguna regla
    // nueva, ni un segundo cálculo.
    missingBlockingCount: decision.rows.filter((r) => r.blocking).length,
  })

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

      <PhaseRail columns={railColumns} />

      <DecisionCard
        data={decision}
        current={currentState}
        targets={targets}
        blockedReasons={blockedReasons}
        onChangeState={onChangeState}
      />

      <LogisticsStepper
        steps={steps}
        daysInCurrentPhase={daysInState}
        elapsedDays={elapsedDays}
        remaining={remaining}
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-4">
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
