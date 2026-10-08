import { notFound } from 'next/navigation'
import { getCurrentProfile } from '@/features/auth/lib/auth'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { getPerspective } from '@/lib/layout/perspective'
import { BackLink } from '@/components/ui/back-link'
import { PageHeader } from '@/components/ui/ui'
import { FlujosScreen } from '@/features/configuracion/components/flujos'
import { FlowTabs } from '@/features/configuracion/components/flujos/flow-tabs'
import {
  createState,
  updateState,
  addTransition,
  removeTransition,
  deleteState,
  reorderStates,
  setStateRoleRule,
  setTransitionRoles,
} from '@/features/configuracion/actions/vehicle-state-actions'
import {
  addChinaRequirement,
  addChinaTransition,
  addChinaUnitStateWait,
  createChinaUnitState,
  deleteChinaUnitState,
  removeChinaRequirement,
  removeChinaTransition,
  reorderChinaUnitStates,
  setChinaRequirementBlocking,
  setChinaRequirementShape,
  setChinaUnitStateRoles,
  updateChinaUnitState,
} from '@/features/configuracion/actions/china-unit-state-actions'
import {
  addPartRequirement,
  addPartStateWait,
  addPartTransition,
  createPartState,
  deletePartState,
  removePartRequirement,
  removePartTransition,
  reorderPartStates,
  setPartRequirementBlocking,
  setPartRequirementShape,
  setPartStateRoles,
  updatePartState,
} from '@/features/configuracion/actions/part-state-actions'
import {
  addRequirement,
  addVehicleStateWait,
  createDocumentType,
  deleteDocumentType,
  removeRequirement,
  renameDocumentType,
  setDocumentTypeActive,
  setRequirementBlocking,
  setRequirementShape,
  setRequirementThreshold,
  swapDocumentTypeOrder,
} from '@/features/configuracion/actions/state-requirement-actions'
import {
  flowFromQuery,
  FLOW_STRUCTURE,
  type FlowKind,
} from '@/features/configuracion/lib/flow-model'
import {
  flowTabAccess,
  resolveFlowTab,
} from '@/features/configuracion/lib/flow-access'
import {
  setFlowClientArrival,
  setFlowRule,
} from '@/features/configuracion/actions/flow-settings-actions'
import { setPhaseContainerWindow } from '@/features/configuracion/actions/phase-container-actions'
import {
  setDocumentTypePurpose,
  setExpenseCategoryPurpose,
  setPhaseCustomsWindow,
} from '@/features/configuracion/actions/customs-config-actions'
import { previewRequirementImpact } from '@/features/configuracion/actions/requirement-impact-actions'
import { setDocumentTypeExpiry } from '@/features/configuracion/actions/document-type-expiry-actions'
import { setFlowTransportOffer } from '@/features/configuracion/actions/flow-transport-actions'
import { getFlujosData } from '@/features/configuracion/queries/flujos'
import { getFlujosAudit } from '@/features/configuracion/queries/flujos-audit'
import { getChinaFlowData } from '@/features/configuracion/queries/flujos-china'
import { getPartFlowData } from '@/features/configuracion/queries/flujos-repuestos'
import { getFlowSettings } from '@/features/configuracion/queries/flow-settings'
import { getFlowTransportData } from '@/features/configuracion/queries/flow-transport'
import { getStateConfigPermissions } from '@/features/configuracion/queries/state-config-permissions'
import { getWebShowcaseSwitches } from '@/features/configuracion/queries/web-showcase'

export const dynamic = 'force-dynamic'

/**
 * Un motor, una pantalla, un flujo por pestaña (docs/flujos-por-origen.md §1.3):
 * `?flujo=usa` (el de siempre; `?flujo=vehiculos` sigue funcionando como alias) o
 * `?flujo=china` o `?flujo=repuestos`. `?fase=<id>` abre la pestaña con esa fase seleccionada (E3: es el enlace de las esperas entre flujos).
 *
 * **El gate es por clave** (§5.3), no sólo por rol: `flowTabAccess` decide quién
 * ve y quién edita cada pestaña —`logistics.state_config.write` la de USA,
 * `flows.china.write` la de China, `flows.parts.write` la de repuestos; dueño y admin
 * ven las tres aunque no escriban—. Sin eso, un rol aditivo sobre asesor que sólo tiene
 * `flows.china.write` o `flows.parts.write` nunca llegaría a su pantalla.
 *
 * **Un `?flujo=` que la persona no puede ver cae a la pestaña que sí puede**
 * (`resolveFlowTab`): ni 404 ni una pantalla vacía. Sólo `notFound()` si no ve
 * ninguna. La perspectiva simulada se respeta: el rol sale de
 * `getPerspective()` y las claves de `getEffectivePermissions()`, que ya viene
 * intersectada con ella.
 */
export default async function FlujosPage({
  searchParams,
}: {
  searchParams: Promise<{
    flujo?: string | string[]
    fase?: string | string[]
  }>
}) {
  const profile = await getCurrentProfile()
  if (!profile || profile.is_blocked) {
    notFound()
  }

  const [{ role }, can, sp] = await Promise.all([
    getPerspective(),
    getEffectivePermissions(),
    searchParams,
  ])
  const access = flowTabAccess({ role, has: (key) => can.has(key) })
  const kind = resolveFlowTab(flowFromQuery(sp.flujo), access)
  if (!kind) {
    notFound()
  }

  const tabs = access.filter((a) => a.canView).map((a) => a.kind)
  const canWrite = access.find((a) => a.kind === kind)?.canWrite ?? false
  // `?fase=` abre la pestaña con esa fase seleccionada: es a donde llevan los enlaces de
  // las esperas («Esperan a este flujo…»). Un valor que no es una fase no selecciona nada.
  const phase = Array.isArray(sp.fase) ? sp.fase[0] : sp.fase
  const initialSelectedId =
    phase && /^[0-9a-f-]{36}$/i.test(phase) ? phase : null

  return (
    <div className="section space-y-6">
      <BackLink href="/configuracion" label="Configuración" />

      {kind === 'parts' ? (
        <PartsFlow
          tabs={tabs}
          canWrite={canWrite}
          initialSelectedId={initialSelectedId}
        />
      ) : kind === 'china' ? (
        <ChinaFlow
          tabs={tabs}
          canWrite={canWrite}
          initialSelectedId={initialSelectedId}
        />
      ) : (
        <UsaFlow tabs={tabs} initialSelectedId={initialSelectedId} />
      )}
    </div>
  )
}

async function UsaFlow({
  tabs,
  initialSelectedId,
}: {
  tabs: FlowKind[]
  initialSelectedId: string | null
}) {
  const [
    data,
    audit,
    { canConfigStates, canWriteCatalog },
    showcase,
    settings,
    transport,
  ] = await Promise.all([
    getFlujosData(),
    getFlujosAudit('usa'),
    getStateConfigPermissions(),
    getWebShowcaseSwitches(),
    getFlowSettings('usa'),
    getFlowTransportData('usa'),
  ])

  const inChain = data.states.filter((s) => s.is_active && !s.is_final).length

  return (
    <>
      <PageHeader
        title="El camino del vehículo USA"
        subtitle={`De la subasta al patio, en ${inChain} fases. Cada cambio de acá afecta a los ${data.states.reduce(
          (acc, s) =>
            s.is_active && !s.is_final
              ? acc + (data.vehicleCounts[s.id] ?? 0)
              : acc,
          0,
        )} vehículos que están en la cadena ahora mismo.`}
      />

      <FlowTabs tabs={tabs} active="usa" />

      <FlujosScreen
        key="usa"
        kind="usa"
        settings={settings}
        transport={transport}
        data={data}
        audit={audit}
        canWrite={canConfigStates}
        canWriteCatalog={canWriteCatalog}
        showUsa={showcase.showUsa}
        viewableFlows={tabs}
        initialSelectedId={initialSelectedId}
        actions={{
          onCreate: createState,
          onUpdate: updateState,
          onAddTransition: addTransition,
          onRemoveTransition: removeTransition,
          onSetTransitionRoles: setTransitionRoles,
          onSetStateRoleRule: setStateRoleRule,
          onDelete: deleteState,
          onReorder: reorderStates,
          onAddRequirement: addRequirement,
          onAddWait: addVehicleStateWait,
          onSetRequirementBlocking: setRequirementBlocking,
          onSetRequirementShape: setRequirementShape,
          onSetRequirementThreshold: setRequirementThreshold,
          onRemoveRequirement: removeRequirement,
          onRenameDocumentType: renameDocumentType,
          onCreateDocumentType: createDocumentType,
          onSetDocumentTypeActive: setDocumentTypeActive,
          onSwapDocumentTypeOrder: swapDocumentTypeOrder,
          onDeleteDocumentType: deleteDocumentType,
          // `bind` y no una flecha: a un Client Component sólo cruza la referencia
          // de la server action (con el flujo ya aplicado), nunca una closure.
          onPreviewImpact: previewRequirementImpact.bind(null, 'usa'),
          onSetFlowRule: setFlowRule.bind(null, 'usa'),
          onSetFlowClientArrival: setFlowClientArrival.bind(null, 'usa'),
          onSetContainerWindow: setPhaseContainerWindow.bind(null, 'usa'),
          onSetFlowTransportOffer: setFlowTransportOffer.bind(null, 'usa'),
          // H8 y H13: la ventana de la declaración y «Se usa como» de los dos catálogos.
          onSetCustomsWindow: setPhaseCustomsWindow,
          onSetDocumentTypePurpose: setDocumentTypePurpose,
          // Paso 5 de chapería: qué vence de cada tipo, desde el «Catálogo de documentos».
          onSetDocumentTypeExpiry: setDocumentTypeExpiry,
          onSetExpenseCategoryPurpose: setExpenseCategoryPurpose,
        }}
      />
    </>
  )
}

async function PartsFlow({
  tabs,
  canWrite,
  initialSelectedId,
}: {
  tabs: FlowKind[]
  canWrite: boolean
  initialSelectedId: string | null
}) {
  const [data, audit, can, settings, transport] = await Promise.all([
    getPartFlowData(),
    getFlujosAudit('parts'),
    getEffectivePermissions(),
    getFlowSettings('parts'),
    getFlowTransportData('parts'),
  ])

  const inChain = data.states.filter((s) => s.is_active && !s.is_final).length
  const { noun } = FLOW_STRUCTURE.parts

  return (
    <>
      <PageHeader
        title="El camino del repuesto"
        subtitle={`De la compra a la entrega, en ${inChain} fases. Cada ${noun.one} recorre este camino por su cuenta, no el proyecto entero.`}
      />

      <FlowTabs tabs={tabs} active="parts" />

      <FlujosScreen
        key="parts"
        kind="parts"
        settings={settings}
        transport={transport}
        data={data}
        audit={audit}
        canWrite={canWrite}
        // El catálogo de documentos de repuestos no se edita acá: vive en
        // /repuestos/catalogos, con otra clave.
        canWriteCatalog={false}
        showUsa={false}
        viewableFlows={tabs}
        initialSelectedId={initialSelectedId}
        documentCatalogHref={
          can.has('parts.project.read') ? '/repuestos/catalogos' : null
        }
        actions={{
          onCreate: createPartState,
          onUpdate: updatePartState,
          onAddTransition: addPartTransition,
          onRemoveTransition: removePartTransition,
          onSetStateRoleRule: setPartStateRoles,
          onDelete: deletePartState,
          onReorder: reorderPartStates,
          onAddRequirement: addPartRequirement,
          onAddWait: addPartStateWait,
          onSetRequirementBlocking: setPartRequirementBlocking,
          onSetRequirementShape: setPartRequirementShape,
          onRemoveRequirement: removePartRequirement,
          onPreviewImpact: previewRequirementImpact.bind(null, 'parts'),
          onSetFlowRule: setFlowRule.bind(null, 'parts'),
          onSetContainerWindow: setPhaseContainerWindow.bind(null, 'parts'),
          onSetFlowTransportOffer: setFlowTransportOffer.bind(null, 'parts'),
        }}
      />
    </>
  )
}

async function ChinaFlow({
  tabs,
  canWrite,
  initialSelectedId,
}: {
  tabs: FlowKind[]
  canWrite: boolean
  initialSelectedId: string | null
}) {
  const [data, audit, can, settings, transport] = await Promise.all([
    getChinaFlowData(),
    getFlujosAudit('china'),
    getEffectivePermissions(),
    getFlowSettings('china'),
    getFlowTransportData('china'),
  ])

  const inChain = data.states.filter((s) => s.is_active && !s.is_final).length
  const { noun } = FLOW_STRUCTURE.china

  return (
    <>
      <PageHeader
        title="El camino de la unidad China"
        subtitle={`De la venta a la entrega, en ${inChain} fases. Cada ${noun.one} recorre este camino por su cuenta, no la cotización entera. Cada cambio de acá afecta a las ${data.states.reduce(
          (acc, s) =>
            s.is_active && !s.is_final
              ? acc + (data.vehicleCounts[s.id] ?? 0)
              : acc,
          0,
        )} unidades que están en el camino ahora mismo.`}
      />

      <FlowTabs tabs={tabs} active="china" />

      <FlujosScreen
        key="china"
        kind="china"
        settings={settings}
        transport={transport}
        data={data}
        audit={audit}
        canWrite={canWrite}
        // El catálogo de tipos de documento de China no se edita acá: vive en
        // /china/tipos-de-documento, con otra clave (`china.catalog.write`).
        canWriteCatalog={false}
        showUsa={false}
        viewableFlows={tabs}
        initialSelectedId={initialSelectedId}
        documentCatalogHref={
          can.has('china.catalog.write') ? '/china/tipos-de-documento' : null
        }
        actions={{
          onCreate: createChinaUnitState,
          onUpdate: updateChinaUnitState,
          onAddTransition: addChinaTransition,
          onRemoveTransition: removeChinaTransition,
          onSetStateRoleRule: setChinaUnitStateRoles,
          onDelete: deleteChinaUnitState,
          onReorder: reorderChinaUnitStates,
          onAddRequirement: addChinaRequirement,
          onAddWait: addChinaUnitStateWait,
          onSetRequirementBlocking: setChinaRequirementBlocking,
          onSetRequirementShape: setChinaRequirementShape,
          onRemoveRequirement: removeChinaRequirement,
          onPreviewImpact: previewRequirementImpact.bind(null, 'china'),
          onSetFlowRule: setFlowRule.bind(null, 'china'),
          onSetContainerWindow: setPhaseContainerWindow.bind(null, 'china'),
          onSetFlowTransportOffer: setFlowTransportOffer.bind(null, 'china'),
        }}
      />
    </>
  )
}
