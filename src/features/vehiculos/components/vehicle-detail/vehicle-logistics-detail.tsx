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
  VehicleTransport,
} from '@/types/database'
import {
  approvedDocumentCounts,
  oneFileTypeIds,
} from '@/features/logistica/lib/document-progress'
import { nextBoardPhase } from '@/features/logistica/lib/next-phase'
import { buildPhaseRailColumns } from '@/features/logistica/lib/phase-rail'
import {
  buildDecisionCard,
  decisionContainerNotice,
} from '@/features/logistica/lib/decision-card'
import { isAdvanceTargetReachable } from '@/features/logistica/lib/advance-panel'
import type { LogisticsStep } from '@/features/logistica/lib/stepper-status'
import type { TaxDueLabel } from '@/features/logistica/lib/tax-payment'
import {
  bitacoraTileSummary,
  documentsTileSummary,
  plataTileSummary,
  relationsTileSummary,
  type DrawerKey,
  type DrawerTileSummary,
} from '@/features/logistica/lib/vehicle-drawers'
import type { PhaseDurationRow } from '@/features/logistica/queries/logistics-metrics'
import {
  chainStanding,
  journeyElapsedDays,
  remainingSteps,
} from '@/features/logistica/lib/vehicle-journey'
import { LogisticsStepper } from '@/features/logistica/components/stepper'
import { VehicleTransportCard } from '@/features/logistica/components'
import type { PortOption } from '@/features/logistica/queries/vehicle-transport'
import type { FlowTransportOptions } from '@/features/configuracion/lib/flow-transport'
import type { ContactOption } from '@/features/contactos/lib/contact-category-purpose'
import {
  BelongsToCard,
  DecisionCard,
  PhaseRail,
  RetiredPhaseNotice,
  VehicleDrawerGrid,
  VehicleQuickLinks,
} from '@/features/logistica/components/vehicle-page'
import { VehicleStateHistoryCard } from '@/features/vehiculos/components/vehicle-detail-sections/vehicle-state-history-card'
import type { ContainerWindow } from '@/lib/container-window'
import type { PhaseLock } from '@/lib/phase-lock'
import type { EntityOutOfRule } from '@/lib/phase-out-of-rule'
import { PhaseOutOfRuleNotice } from '@/components/ui/phase-out-of-rule-notice'
import { EntityWaitsPanel } from '@/components/ui/entity-waits-panel'
import type { WaitEntry } from '@/lib/entity-waits'
import { DocumentChecklistPanel } from './document-checklist'
import { DocumentHistoryPanel } from './document-history-panel'
import { ExpensesPanel } from './expenses-panel'
import { MarginCard } from './margin-card'

/**
 * Cuerpo del detalle logístico de un vehículo, opción `1a` del rediseño de
 * `docs/rediseno/detalle-vehiculo.md` — **este commit cubre escritorio
 * (`≥lg`): identidad (sin cambios), riel de 3 fases, tarjeta de decisión con
 * su paso guiado, y los cuatro cajones.** La hoja inferior de teléfono es un
 * commit posterior.
 *
 * **Los bloqueantes son los de la fase DESTINO, no la actual** — es la causa
 * de la confusión que el rediseño corrige: `PhaseNowCard` (retirada en el
 * commit anterior) mostraba los requisitos de la fase actual y decía "es lo
 * que frena la salida", que no era cierto: `change_vehicle_state()` valida
 * los requisitos de la fase a la que se entra, nunca los de la que se deja.
 * El riel y la tarjeta de decisión resuelven el destino con
 * `nextBoardPhase()` —el mismo camino feliz que usa
 * `logistics_chain_summary()` en SQL— y parten sus requisitos con
 * `buildDecisionCard`, que reusa `splitPhaseRequirements` (el mismo
 * predicado que ya armaba `missingRequirementsByState` en
 * `vehicle-logistics.ts`): ninguna regla nueva, la misma que ya alimentaba
 * `StateChanger`.
 *
 * **El botón de la tarjeta abre el paso guiado** (`AdvancePanel`), un panel
 * lateral sobre el destino del camino feliz: mismas filas —no una segunda
 * lectura—, subida y aprobación ahí mismo, nota opcional, y el movimiento
 * recién al confirmar, por la misma action. `StateChanger` no cambió y sigue
 * en la cabecera de la página como camino para cualquier otro destino.
 *
 * **Los cuatro cajones reusan los paneles que ya existen, tal cual, sin
 * reescribirlos.** `DocumentChecklistPanel` + `DocumentHistoryPanel`
 * (*Documentos*), `ExpensesPanel` + `MarginCard` (*Plata*),
 * `VehicleRelationsSection` (*Relaciones*) y `LogisticsStepper` +
 * `VehicleStateHistoryCard` (*Bitácora*; en la página de logística, el bloc de notas) — lo nuevo es
 * `VehicleDrawerGrid`, el contenedor, y los números de la carátula
 * (`lib/vehicle-drawers.ts`, puro, con test), no el contenido. `LogisticsStepper`
 * no se modificó: sigue siendo el mismo componente que comparten
 * `flow-explainer` y el stepper del embarque (retirado en el paso de Embarques).
 *
 * **`#gastos-panel` y `#relaciones` ahora abren su cajón** en vez de hacer
 * scroll a un nodo que antes existía siempre — `VehicleDrawerGrid` escucha
 * esos dos hashes (los mismos strings de siempre, no se renombraron) y los
 * traduce a *Plata* / *Relaciones*. Este último muestra la ficha comercial,
 * cliente y cotizaciones; el embarque y la declaración van aparte, en la
 * tarjeta `BelongsToCard` («Pertenece a»), debajo del transporte.
 *
 * **`VehicleQuickLinks` perdió sus atajos "Gastos" y "La cadena"** — ver su
 * propio comentario: a 1440×900 con los cuatro cajones, la fila de 4
 * tarjetas se pasaba por exactamente su propio alto del presupuesto
 * "sin scroll"; los dos que quedan (Ficha comercial, Archivos) son texto,
 * no tarjetas, y los dos que se fueron ya tienen otro camino (el cajón
 * *Plata* y la sidebar de la sección, respectivamente).
 *
 * **Plata sin `logistics.margin.read`**: `margin` llega `null` (mismo
 * gateo de siempre, en `getVehicleMargin()`), así que la carátula muestra
 * solo lo gastado —nunca un margen en `$0`, que leería "no ganamos nada" en
 * vez de "no sé"— y el cajón no monta `MarginCard`.
 *
 * **Deriva presentación, no datos.** Todo lo que calcula sale de
 * `lib/vehicle-journey`, `lib/phase-rail`, `lib/decision-card` y
 * `lib/vehicle-drawers` (puro, con test) sobre lo que `getVehicleFlow` ya
 * trajo: ni una query nueva, ni un `.in()` sin cota. El promedio por fase y
 * las transiciones los pide la página una vez (una vista pre-agregada y
 * `vehicle_state_transitions`, respectivamente) y bajan enteros por props.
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
 * cortando ANTES de esta lógica: sin acceso, no se monta ni un cajón.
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
  onChangeState,
  documents,
  documentTypes,
  requirementsByState,
  missingNonDocumentByState,
  missingContainerStateIds = [],
  expenses,
  expenseCategories,
  contactCompanies,
  canWriteDocuments,
  canWriteExpenses,
  shipmentReference,
  activeCustomsDeclaration,
  customsTaxDue,
  margin,
  relationsAnchor,
  relations,
  onAddExpense,
  onUpdateExpense,
  onDeleteExpense,
  transport,
  ports,
  carrier,
  offer,
  phaseLock,
  containerWindow,
  outOfRule = null,
  outOfRuleFieldDetails = {},
  outOfRuleDocDetails = {},
  waits = [],
  canWriteTransport,
  onSaveTransport,
  customsCard = null,
  bodyworkCard = null,
  bodyworkHint = null,
  partsCard,
  notesBlock = null,
  notesCount,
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
  /** Destinos que `resolveStateTargets` ya filtró por `is_active` y
   *  `allowed_roles`. La tarjeta de decisión los mira para decidir si el
   *  destino del camino feliz es ACCIONABLE (alcanzable ≠ desbloqueado);
   *  `blockedReasons` no baja acá porque es del `StateChanger` de la cabecera,
   *  que sigue listando todos los destinos. */
  targets: VehicleState[]
  /** El mismo `changeVehicleStatePhase` que ya usa el `StateChanger` de la
   *  cabecera — el paso guiado confirma por el mismo camino, no por una
   *  acción distinta. */
  onChangeState: (
    toStateId: string,
    note: string | null,
  ) => Promise<{ ok?: boolean; error?: string }>
  documents: VehicleDocumentRow[]
  documentTypes: DocumentType[]
  requirementsByState: Record<string, VehicleDocumentRequirement[]>
  /** stateId -> lo que frena la entrada y NO es un documento: los datos que faltan y las
   *  esperas a repuestos sin cumplir (A5b y E2), ya redactados. La tarjeta de decisión y el
   *  paso guiado los muestran junto a los documentos: antes sólo miraban documentos y
   *  dejaban confirmar un movimiento que la base rechazaba. */
  missingNonDocumentByState: Record<string, string[]>
  /** H9: las fases cuyo contenedor o referencia (requisito de dato bloqueante) todavía falta. */
  missingContainerStateIds?: readonly string[]
  expenses: VehicleExpenseRow[]
  expenseCategories: ExpenseCategory[]
  contactCompanies: { id: string; name: string }[]
  canWriteDocuments: boolean
  canWriteExpenses: boolean
  /** La referencia de embarque de su transporte (el grupo al que pertenece),
   *  o `null` si no tiene. */
  shipmentReference: string | null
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
  transport: VehicleTransport | null
  ports: PortOption[]
  carrier: ContactOption | null
  offer: FlowTransportOptions | null
  phaseLock?: PhaseLock | null
  /** H9: si la fase actual deja asignar contenedor y referencia (`null` sin fase o sin permiso de editar). */
  containerWindow?: ContainerWindow | null
  /** H3: lo que le falta para cumplir su fase actual (`null` = la cumple, o quien mira no lo ve). */
  outOfRule?: EntityOutOfRule | null
  /** Etiqueta de un dato fuera de regla → su detalle (el umbral de chapería), para el aviso. */
  outOfRuleFieldDetails?: Readonly<Record<string, string>>
  /** Etiqueta de un documento fuera de regla → «venció el 12/11, subí uno nuevo…», para el aviso. */
  outOfRuleDocDetails?: Readonly<Record<string, string>>
  /** H10: sus esperas a Repuestos (frenan, se cumplen, o no aplican y por qué); vacío = no hay panel. */
  waits?: readonly WaitEntry[]
  canWriteTransport: boolean
  onSaveTransport: (fd: FormData) => Promise<ActionResult>
  /** La tarjeta «Repuestos» (B12), ya montada por la página; `null` sin `parts.project.read`. */
  partsCard: React.ReactNode
  /**
   * La tarjeta «Declaración de aduana» (gestión de la DUI desde la ficha), ya montada por la página
   * como `partsCard`: `vehiculos` no importa de `logistica` lo que sólo `logistica` sabe armar.
   * Sin ella la ficha queda con la fila de sólo lectura de «Pertenece a».
   */
  customsCard?: React.ReactNode
  /**
   * La tarjeta «Chapería» (paso 2 de chapería/llegadas/vencimientos), ya montada por la página como
   * `customsCard`: es de `logistica`, que sabe armarla. Va debajo de «Transporte».
   */
  bodyworkCard?: React.ReactNode
  /** «Chapería 30 %» para la carátula de *Plata*; `null` sin presupuesto o a quien no lee los pagos. */
  bodyworkHint?: string | null
  /**
   * El bloc de notas del vehículo (S2), ya montado por la página como `partsCard` y
   * `customsCard`: es de `logistica`, que sabe armarlo. Con él, el cajón *Bitácora* muestra la
   * línea de tiempo del bloc —que ya incluye los cambios de fase— EN VEZ de `VehicleStateHistoryCard`.
   * Sin él (`null`) queda el historial de sólo lectura de siempre.
   */
  notesBlock?: React.ReactNode
  /** Cuántas notas trae el bloc, para la carátula del cajón. Sin él la carátula no las cuenta. */
  notesCount?: number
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

  const approvedCounts = approvedDocumentCounts(documents)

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
    approvedCounts,
    otherMissing: nextState
      ? (missingNonDocumentByState[nextState.id] ?? [])
      : [],
  })

  // H9: si la siguiente pide el contenedor y la fase actual no deja asignarlo, la persona queda
  // trabada; la tarjeta lo dice. La marca sale de la fase actual (no de `containerWindow`, que es
  // `null` sin permiso de editar el transporte): la causa vale para cualquiera que mire.
  const containerNotice = decisionContainerNotice({
    currentState,
    target: decision.target,
    missingContainerStateIds,
  })

  // Una sola lectura de «alcanzable ≠ desbloqueado»: decide si la tarjeta
  // ofrece el paso guiado Y si la pantalla tiene que reservar, por debajo de
  // `lg`, el alto de la barra anclada que ese paso guiado monta al pie.
  const guidedAdvance = isAdvanceTargetReachable({
    target: decision.target,
    targets,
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
    missingBlockingCount:
      decision.rows.filter((r) => r.blocking).length +
      decision.otherMissing.length,
  })

  const expensesTotalUsd = expenses.reduce(
    (sum, e) => sum + (e.amount_usd ?? 0),
    0,
  )

  // Las cuatro carátulas — cada una sale de datos que esta pantalla YA
  // recibe; ver `lib/vehicle-drawers.ts` para qué predicado usa cada una.
  const summaries: Record<DrawerKey, DrawerTileSummary> = {
    documentos: documentsTileSummary({
      requirementsByState,
      approvedCounts,
      steps,
      currentState,
      documents,
    }),
    plata: plataTileSummary({ expensesTotalUsd, margin, bodyworkHint }),
    relaciones: relationsTileSummary(),
    bitacora: bitacoraTileSummary({
      history,
      elapsedDays,
      ...(notesCount != null ? { notesCount } : {}),
    }),
  }

  const bodies: Record<DrawerKey, React.ReactNode> = {
    documentos: (
      <div className="space-y-6">
        <DocumentChecklistPanel
          vehicleId={vehicleId}
          documents={documents}
          requirementsByState={requirementsByState}
          steps={steps}
          currentState={currentState}
          canWrite={canWriteDocuments}
        />
        <DocumentHistoryPanel
          vehicleId={vehicleId}
          documents={documents}
          documentTypes={documentTypes}
          canWrite={canWriteDocuments}
          oneFileTypeIds={oneFileTypeIds(
            Object.values(requirementsByState).flat(),
          )}
        />
      </div>
    ),
    plata: (
      <div className="space-y-6">
        <ExpensesPanel
          expenses={expenses}
          expenseCategories={expenseCategories}
          contactCompanies={contactCompanies}
          canWrite={canWriteExpenses}
          onAdd={onAddExpense}
          onUpdate={onUpdateExpense}
          onDelete={onDeleteExpense}
        />
        {margin && <MarginCard margin={margin} />}
      </div>
    ),
    relaciones: <div id={relationsAnchor}>{relations}</div>,
    bitacora: (
      <div className="space-y-6">
        <LogisticsStepper
          steps={steps}
          daysInCurrentPhase={daysInState}
          elapsedDays={elapsedDays}
          remaining={remaining}
        />
        {notesBlock ?? (
          <VehicleStateHistoryCard history={history} allStates={allStates} />
        )}
      </div>
    ),
  }

  return (
    // El `pb` de teléfono reserva el alto de la barra anclada del paso guiado
    // (botón de 48 px + pista + safe area): sin él la barra fija taparía la
    // última fila de la pantalla. Solo cuando esa barra existe.
    <div className={`space-y-2 ${guidedAdvance ? 'pb-28 lg:pb-0' : ''}`}>
      <RetiredPhaseNotice
        standing={standing}
        currentState={currentState}
        daysInState={daysInState}
        totalSteps={steps.length}
      />

      <PhaseRail columns={railColumns} />

      {/* H3: lo que la fase ACTUAL pide y este vehículo no tiene — al lado de lo que falta para la siguiente. */}
      {outOfRule && (
        <PhaseOutOfRuleNotice
          outOfRule={outOfRule}
          fieldDetails={outOfRuleFieldDetails}
          docDetails={outOfRuleDocDetails}
        />
      )}

      <DecisionCard
        data={decision}
        reachable={guidedAdvance}
        vehicleId={vehicleId}
        documents={documents}
        canWriteDocuments={canWriteDocuments}
        containerNotice={containerNotice}
        onChangeState={onChangeState}
      />

      {/* H10: las esperas a Repuestos de las fases que vienen — junto a lo que falta para la siguiente. */}
      <EntityWaitsPanel entries={waits} />

      <VehicleDrawerGrid summaries={summaries} bodies={bodies} />

      <VehicleTransportCard
        transport={transport}
        ports={ports}
        carrier={carrier}
        offer={offer}
        phaseLock={phaseLock ?? null}
        containerWindow={containerWindow ?? null}
        canWrite={canWriteTransport}
        onSave={onSaveTransport}
      />

      {bodyworkCard}

      {customsCard}

      <BelongsToCard
        shipmentReference={shipmentReference}
        activeCustomsDeclaration={activeCustomsDeclaration}
        customsTaxDue={customsTaxDue}
      />

      {partsCard}

      <VehicleQuickLinks
        vehicleId={vehicleId}
        documentsCount={documents.length}
      />
    </div>
  )
}
