'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  BookText,
  Eye,
  Plus,
  Receipt,
  RotateCw,
  TriangleAlert,
} from 'lucide-react'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  applyOrderOverride,
  buildDocumentTypeCatalog,
  buildFlowModel,
  canDeleteDocumentType,
  countNoun,
  FLOW_LABEL,
  FLOW_ORDER,
  FLOW_STRUCTURE,
  nounForms,
  requirementName,
  stateCascade,
  stateDeletionBlockers,
  stateRefFlow,
  type DocumentTypeUsage,
  type FlowConnectionsInput,
  type FlowGroup,
  type FlowKind,
  type FlowRequirement,
  type FlowStateRef,
  type FlowStateVM,
} from '@/features/configuracion/lib/flow-model'
import {
  FLOW_RULE_META,
  resolveFlowRules,
  type FlowRule,
  type FlowRules,
} from '@/features/configuracion/lib/flow-rules'
import type { FlowTransportOfferInput } from '@/features/configuracion/lib/flow-transport'
import type { FlowTransportData } from '@/features/configuracion/queries/flow-transport'
import type {
  AddRequirementInput,
  RequirementShapeInput,
} from '@/features/configuracion/actions/state-requirement-actions'
import {
  expectedListVersion,
  reorderToSlots,
} from '@/features/configuracion/lib/state-reorder'
import type { FlujosData } from '@/features/configuracion/queries/flujos'
import type { FlujosAuditRow } from '@/features/configuracion/queries/flujos-audit'
import {
  candidateOf,
  impactSentence,
  type RequirementCandidate,
  type RequirementImpact,
} from '@/features/configuracion/lib/phase-out-of-rule'
import type { RequirementImpactResult } from '@/features/configuracion/actions/requirement-impact-actions'
import { formatThresholdPct } from '@/features/configuracion/lib/flow-fields'
import {
  hasAdvisor,
  ownerAdminOnlyWarnings,
  phaseRule,
  revertImpact,
  transitionRule,
  withAdvisor,
  type RoleRuleDraft,
} from '@/features/configuracion/lib/flow-role-rules'
import { nobodyCanMoveMessage } from '@/features/configuracion/lib/part-role-rules'
import type { UserRole } from '@/types/database'
import { DocumentCatalogModal } from './document-catalog-modal'
import { ExpenseCategoriesModal } from './expense-categories-modal'
import { FlowChain } from './flow-chain'
import { FlowChecks } from './flow-checks'
import { FlowHistory } from './flow-history'
import { FlowInspector } from './flow-inspector'
import { FlowList } from './flow-list'
import { FlowSettingsPanel } from './flow-settings-panel'
import { FlowTransportModal } from './flow-transport-modal'
import { NewStateForm } from './new-state-form'

type ActionResult = { ok?: boolean; error?: string; conflict?: boolean }

export type UpdateStatePatch = {
  name?: string
  description?: string | null
  color?: string
  icon?: string | null
  is_initial?: boolean
  is_final?: boolean
  allowed_roles?: UserRole[]
  sort_order?: number
  is_active?: boolean
  is_logistics_phase?: boolean
  stale_after_days?: number | null
  is_public_listing?: boolean
  is_client_visible?: boolean
  client_label?: string | null
  client_description?: string | null
  counts_as_parts_arrival?: boolean
}

type View = 'camino' | 'lista' | 'historial'

const VIEWS = [
  { value: 'camino', label: 'El camino' },
  { value: 'lista', label: 'Lista' },
  { value: 'historial', label: 'Historial de cambios' },
] as const

export interface FlujosActions {
  onCreate: (fd: FormData) => Promise<ActionResult>
  onUpdate: (
    id: string,
    patch: UpdateStatePatch,
    expectedUpdatedAt?: string,
  ) => Promise<ActionResult>
  onAddTransition: (fromId: string, toId: string) => Promise<ActionResult>
  onRemoveTransition: (id: string) => Promise<ActionResult>
  /**
   * La regla de roles de una transición (`set_vehicle_transition_roles`, A7):
   * su lista propia (`null` = usar la regla de la fase) y los roles
   * adicionales (reemplazo completo). **Sólo vehículos**: las transiciones de
   * repuestos no tienen lista propia (§4.3) y el inspector no la ofrece.
   */
  onSetTransitionRoles?: (
    id: string,
    allowedRoles: UserRole[] | null,
    roleIds: string[],
  ) => Promise<ActionResult>
  /**
   * La regla de roles de una fase: en vehículos, roles adicionales y, si
   * cambió, el enum; en repuestos, el conjunto de roles (`allowedRoles` no
   * viaja nunca).
   */
  onSetStateRoleRule: (
    stateId: string,
    rule: { allowedRoles?: UserRole[]; roleIds: string[] },
    expectedUpdatedAt?: string,
  ) => Promise<ActionResult>
  /**
   * Borrado real (`delete_vehicle_state` / `delete_part_state`): cascadea sus
   * transiciones y requisitos, y sólo se rechaza si la fase se usó.
   */
  onDelete: (id: string) => Promise<ActionResult>
  onAddRequirement: (
    stateId: string,
    input: AddRequirementInput,
  ) => Promise<ActionResult>
  onSetRequirementBlocking: (
    id: string,
    isBlocking: boolean,
  ) => Promise<ActionResult>
  onSetRequirementShape: (
    id: string,
    input: RequirementShapeInput,
  ) => Promise<ActionResult>
  /**
   * Cambiar el % de un requisito con umbral (`set_state_requirement_threshold`, paso 3b de
   * chapería). **Sólo USA**: ninguna clave de Repuestos ni de China toma umbral. El tercer
   * argumento es el % que la pantalla mostraba (`PT409` si ya no es el de la fila).
   */
  onSetRequirementThreshold?: (
    id: string,
    thresholdPct: number,
    expectedThresholdPct: number,
  ) => Promise<ActionResult>
  onRemoveRequirement: (id: string) => Promise<ActionResult>
  /**
   * El «¿cuántos quedarían fuera de regla?» (H3) de un requisito de una fase —existente o por agregar—:
   * lo calcula la base, con el mismo evaluador que la RPC de cambio de fase, y sólo cuenta lo que quien
   * mira puede ver. Sin esto la pantalla avisa como antes, sin el número.
   */
  onPreviewImpact?: (
    stateId: string,
    candidate: RequirementCandidate,
  ) => Promise<RequirementImpactResult>
  /**
   * Agregar una espera a una fase del otro flujo (`add_*_state_wait`, E3): sólo existe
   * donde el flujo tiene vínculo con otro. Nace en «solo avisa»; para que bloquee se usa
   * `onSetRequirementBlocking`, igual que con un documento.
   */
  onAddWait?: (stateId: string, waitStateId: string) => Promise<ActionResult>
  /** El catálogo de tipos de documento es de vehículos: el de repuestos vive en `/repuestos/catalogos`. */
  onRenameDocumentType?: (id: string, name: string) => Promise<ActionResult>
  /**
   * `orderedIds` es UN grupo (cadena, salidas o jubilados), nunca las 24
   * fases — ver el comentario de archivo de `reorderStates`.
   */
  onReorder: (
    orderedIds: string[],
    expectedUpdatedAt?: string,
  ) => Promise<ActionResult>
  onCreateDocumentType?: (
    name: string,
    description?: string,
  ) => Promise<ActionResult>
  onSetDocumentTypeActive?: (
    id: string,
    isActive: boolean,
  ) => Promise<ActionResult>
  onSwapDocumentTypeOrder?: (idA: string, idB: string) => Promise<ActionResult>
  onDeleteDocumentType?: (id: string) => Promise<ActionResult>
  /**
   * Encender o apagar una regla del flujo (`set_flow_rule`, §4.3). El tercer
   * argumento es el `updated_at` de `flow_settings` que la pantalla leyó (`null`
   * = el flujo todavía no tiene fila), para el conflicto de edición concurrente.
   */
  onSetFlowRule?: (
    rule: FlowRule,
    enabled: boolean,
    expectedUpdatedAt: string | null,
  ) => Promise<ActionResult>
  /**
   * Reemplazar la oferta de transporte del flujo (`set_flow_transport_offer`,
   * §5.2). El segundo argumento es el `updated_at` de `flow_settings` que la
   * pantalla leyó (`null` = el flujo todavía no tiene fila).
   */
  onSetFlowTransportOffer?: (
    offer: FlowTransportOfferInput,
    expectedUpdatedAt: string | null,
  ) => Promise<ActionResult>
  /**
   * Elegir o vaciar (`null`) la fase de llegada para el cliente (`set_flow_client_arrival`, H19).
   * Sólo USA. El segundo argumento es el `updated_at` de `flow_settings` que la pantalla leyó.
   */
  onSetFlowClientArrival?: (
    stateId: string | null,
    expectedUpdatedAt: string | null,
  ) => Promise<ActionResult>
  /**
   * Encender o apagar «Se puede asignar contenedor» en una fase (`set_phase_container_window`,
   * H9): en los tres flujos, con el flujo ya aplicado por la página (`bind`). El tercer argumento
   * es el `updated_at` de la FASE que la pantalla leyó, para el conflicto de edición concurrente.
   * Es una acción propia y no una clave de `onUpdate`: no entra al patch de las tres RPC de fase.
   */
  onSetContainerWindow?: (
    stateId: string,
    allows: boolean,
    expectedUpdatedAt?: string,
  ) => Promise<ActionResult>
  /**
   * Encender o apagar «Se puede meter o sacar de una declaración» en una fase de USA
   * (`set_phase_customs_window`, H8). Mismo contrato que `onSetContainerWindow`.
   */
  onSetCustomsWindow?: (
    stateId: string,
    allows: boolean,
    expectedUpdatedAt?: string,
  ) => Promise<ActionResult>
  /** «Se usa como» de un tipo de documento (H13, `set_document_type_purpose`). `null` = desmarcar. */
  onSetDocumentTypePurpose?: (
    id: string,
    purpose: string | null,
  ) => Promise<ActionResult>
  /**
   * Qué vence de un tipo de documento (paso 5 de chapería, `set_document_type_expiry`): el modo
   * (`null` = no vence), la vigencia sugerida y los días de aviso. `expectedUpdatedAt` es el
   * `updated_at` del tipo que se leyó: PT409 si cambió.
   */
  onSetDocumentTypeExpiry?: (
    id: string,
    mode: 'renew' | 'request' | null,
    validityDays: number | null,
    warnDays: number | null,
    expectedUpdatedAt: string,
  ) => Promise<ActionResult>
  /** «Se usa como» de una categoría de gasto (H13, `set_expense_category_purpose`). */
  onSetExpenseCategoryPurpose?: (
    id: string,
    purpose: string | null,
  ) => Promise<ActionResult>
}

/**
 * Una acción que sólo existe en un flujo. Con la capacidad apagada la pantalla
 * no ofrece nunca el botón que la llama; esto es el cinturón: si alguna vez
 * llegara a invocarse, dice por qué en vez de no hacer nada.
 */
function missingAction(): Promise<ActionResult> {
  return Promise.resolve({ error: 'Esta acción no existe en este flujo.' })
}

/** Las fases activas del otro extremo, agrupadas por flujo (pestañas) y ordenadas por fase. */
function offerOf(connections: FlowConnectionsInput) {
  const rank = (o: FlowStateRef) =>
    FLOW_ORDER.indexOf(stateRefFlow(o, connections.otherKind))
  return {
    flow: connections.otherKind,
    states: connections.otherStates
      .filter((o) => o.isActive)
      .sort((a, b) => rank(a) - rank(b) || a.sortOrder - b.sortOrder),
  }
}

export function FlujosScreen({
  kind = 'usa',
  settings,
  transport,
  data,
  audit,
  canWrite,
  canWriteCatalog,
  showUsa,
  documentCatalogHref = null,
  viewableFlows = [],
  initialSelectedId = null,
  actions,
}: {
  /**
   * El flujo que muestra (`?flujo=`, §1.1). Decide el cableado
   * (`FLOW_STRUCTURE`) y cómo se llama lo que recorre el flujo; qué secciones del
   * inspector existen lo deciden las reglas (`settings`). La
   * página lo monta con `key={kind}`: cambiar de pestaña no arrastra la
   * selección ni los diálogos abiertos.
   */
  kind?: FlowKind
  /**
   * Las reglas del flujo, de `flow_settings` (§4): vigentes —soportadas y
   * encendidas— y el `updated_at` para el bloqueo optimista. Sin esto la pantalla
   * usa las de hoy (`resolveFlowRules`) y no muestra el panel «Ajustes del flujo».
   */
  settings?: {
    rules: FlowRules
    updatedAt: string | null
    /**
     * La regla «Para el cliente, el vehículo llegó al entrar a: [fase]» (H19). Ausente = la pantalla
     * no muestra la fila ni avisa en «Revisar» (los tests que no la miran); sólo USA la usa.
     */
    clientArrivalStateId?: string | null
  }
  /**
   * La oferta de transporte (T1, §5): las listas, con quién comparte cada flujo y
   * entre qué se elige. Sin esto el panel no muestra el bloque «Transporte».
   */
  transport?: FlowTransportData
  data: FlujosData
  audit: FlujosAuditRow[]
  canWrite: boolean
  /**
   * Gate del catálogo de tipos de documento (`logistics.catalog.write`),
   * distinto de `canWrite` (`logistics.state_config.write`). Hoy dan owner+
   * admin los dos, pero son permisos separados — ver
   * `denyUnlessCanWriteCatalog`.
   */
  canWriteCatalog: boolean
  /**
   * `web_settings.show_usa`, para que el inspector pueda decir que marcar una
   * fase como vitrina no muestra nada mientras el catálogo USA del sitio esté
   * apagado.
   */
  showUsa: boolean
  /**
   * Con el catálogo de documentos fuera de esta pantalla (repuestos), a dónde
   * lleva el botón. `null` = la persona no tiene cómo llegar (no entra a esa
   * sección) y el botón no se muestra.
   */
  documentCatalogHref?: string | null
  /**
   * Los flujos cuya pestaña puede ver quien mira. Las esperas de otro flujo se ven en
   * todos los casos, pero sólo se enlazan a una pestaña que se puede abrir.
   */
  viewableFlows?: readonly FlowKind[]
  /** La fase que abre seleccionada (`?fase=`): el enlace de una espera desde otra pestaña. */
  initialSelectedId?: string | null
  actions: FlujosActions
}) {
  const caps = FLOW_STRUCTURE[kind]
  const f = nounForms(kind)
  const rules = settings?.rules ?? resolveFlowRules(kind)
  // H19: la regla de llegada para el cliente sólo existe en USA y sólo si la página la leyó.
  const clientArrivalStateId =
    kind === 'usa' ? settings?.clientArrivalStateId : undefined
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [pending, startTransition] = useTransition()

  const [view, setView] = useState<View>('camino')
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId)
  const [newStateOpen, setNewStateOpen] = useState(false)
  const [catalogOpen, setCatalogOpen] = useState(false)
  const [expenseCatalogOpen, setExpenseCatalogOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [stale, setStale] = useState(false)
  const [transportOpen, setTransportOpen] = useState(false)

  /**
   * Repintado optimista de un arrastre en curso o recién soltado, para UN
   * grupo. Se resincroniza solo cuando llega `data` fresco del servidor (el
   * patrón de `CategoriesScreen`/`GuiasScreen`: comparar contra el `data`
   * anterior durante el render, no en un efecto) — así que un `router.
   * refresh()` exitoso lo reemplaza sin parpadeo, y no hace falta limpiarlo a
   * mano en el `then` del éxito.
   */
  const [orderOverride, setOrderOverride] = useState<{
    group: FlowGroup
    ids: string[]
  } | null>(null)
  /**
   * Repintado optimista de un borrado en curso: la fase desaparece de las
   * tres listas apenas se confirma el diálogo, sin esperar el viaje al
   * servidor. Mismo patrón que `orderOverride` — se descarta si la RPC
   * rechaza (la fase vuelve a aparecer) y se resincroniza solo cuando llega
   * `data` fresco (ver el `if` de abajo), así que un `router.refresh()`
   * exitoso lo reemplaza sin parpadeo.
   */
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [prevData, setPrevData] = useState(data)
  if (data !== prevData) {
    setPrevData(data)
    setOrderOverride(null)
    setDeletingId(null)
  }

  const model = useMemo(
    () =>
      buildFlowModel({
        kind,
        rules,
        states: deletingId
          ? data.states.filter((s) => s.id !== deletingId)
          : data.states,
        transitions: data.transitions,
        requirements: data.requirements,
        documentTypes: data.documentTypes,
        vehicleCounts: data.vehicleCounts,
        historyCounts: data.historyCounts,
        autoAssignCounts: data.autoAssignCounts,
        durations: data.durations,
        staleDefaultDays: data.staleDefaultDays,
        connections: data.connections,
        roleGrants: data.roleGrants,
        ...(data.outOfRule ? { outOfRule: data.outOfRule } : {}),
        ...(clientArrivalStateId !== undefined &&
        data.shipmentReferenceCount != null
          ? {
              clientArrival: {
                stateId: clientArrivalStateId,
                vehiclesWithReference: data.shipmentReferenceCount,
              },
            }
          : {}),
      }),
    [kind, rules, data, deletingId, clientArrivalStateId],
  )

  const documentCatalog = useMemo(
    () =>
      buildDocumentTypeCatalog(
        data.documentTypes,
        data.requirements,
        data.documentUsageCounts,
        data.documentReferenceCounts,
      ),
    [data],
  )

  const selected = selectedId ? (model.byId.get(selectedId) ?? null) : null

  const naturalGroup = (group: FlowGroup) =>
    group === 'chain'
      ? model.chain
      : group === 'exits'
        ? model.exits
        : model.retired

  function orderedGroup(group: FlowGroup) {
    const natural = naturalGroup(group)
    return orderOverride && orderOverride.group === group
      ? applyOrderOverride(natural, orderOverride.ids)
      : natural
  }

  const chainOrdered = orderedGroup('chain')
  const exitsOrdered = orderedGroup('exits')
  const retiredOrdered = orderedGroup('retired')

  function handleReorderPreview(group: FlowGroup, ids: string[]) {
    setOrderOverride({ group, ids })
  }

  /**
   * El único de los handlers de `FlowList` que golpea el servidor. Si la RPC
   * rechaza (conflicto PT409 por lista vieja, o cualquier otro error), el override se
   * limpia y la lista vuelve a como estaba — nunca se queda mostrando un
   * orden que no se guardó.
   */
  function handleReorderCommit(group: FlowGroup, ids: string[]) {
    setOrderOverride({ group, ids })

    const rows = naturalGroup(group).map((v) => v.state)
    const result = reorderToSlots(rows, ids)
    if (!result.ok || result.changes.length === 0) {
      setOrderOverride(null)
      return
    }

    setError(null)
    startTransition(async () => {
      const res = await actions.onReorder(ids, expectedListVersion(rows))
      if (res.error) {
        setError(res.error)
        setStale(res.conflict === true)
        setOrderOverride(null)
        return
      }
      setStale(false)
      router.refresh()
    })
  }

  /**
   * Toda mutación pasa por acá. Si la RPC devuelve el conflicto de edición
   * concurrente, además del mensaje se levanta `stale`, que ofrece recargar:
   * la pantalla que quedó atrás no puede seguir guardando sin releer, o vuelve
   * a pisar lo mismo.
   */
  function runMutation(fn: () => Promise<ActionResult>) {
    setError(null)
    startTransition(async () => {
      const res = await fn()
      if (res.error) {
        setError(res.error)
        setStale(res.conflict === true)
        return
      }
      setStale(false)
      router.refresh()
    })
  }

  /**
   * El «cuántos quedarían fuera de regla» de un requisito, o `null` si no se puede decir (la pantalla
   * no lo ofrece, o la base no pudo calcularlo): nunca bloquea lo que se está haciendo.
   */
  async function previewImpact(
    stateId: string,
    candidate: RequirementCandidate,
  ): Promise<RequirementImpact | null> {
    if (!actions.onPreviewImpact) {
      return null
    }
    const res = await actions.onPreviewImpact(stateId, candidate)
    return 'impact' in res ? res.impact : null
  }

  async function handleRemoveRequirement(r: FlowRequirement) {
    const name = requirementName(r)
    const ok = await confirm(
      r.isBlocking
        ? `«${name}» hoy bloquea la entrada a esta fase. Al quitarlo, ${f.los} ${caps.noun.many} van a poder entrar sin ${
            r.kind === 'document'
              ? 'ese documento'
              : r.kind === 'wait'
                ? 'esa espera'
                : 'ese dato'
          }. ¿Lo quitás?`
        : `¿Quitar «${name}» de lo que se pide en esta fase?`,
      { title: 'Quitar requisito', confirmLabel: 'Quitar' },
    )
    if (ok) {
      runMutation(() => actions.onRemoveRequirement(r.id))
    }
  }

  async function handleSetBlocking(id: string, isBlocking: boolean) {
    if (isBlocking) {
      const req = selected?.requirements.find((r) => r.id === id)
      // H3: de los que ya están adentro, cuántos no lo cumplen y quedarían fuera de regla (los lista la base).
      const candidate = req ? candidateOf(req) : null
      const impact =
        candidate && selected
          ? await previewImpact(selected.state.id, candidate)
          : null
      const impactText = impact ? impactSentence(kind, impact) : null
      const ok = await confirm(
        (req?.wait
          ? `Al marcarla como bloqueante, ${f.ningun} ${caps.noun.one} va a poder entrar a esta fase ${
              kind === 'parts'
                ? `hasta que su ${FLOW_STRUCTURE[req.wait.flow].noun.one} llegue a «${req.wait.stateName}» de ${FLOW_LABEL[req.wait.flow]}`
                : `hasta que sus repuestos en curso lleguen a «${req.wait.stateName}» de ${FLOW_LABEL[req.wait.flow]}`
            }. Los que ya están adentro no se tocan, pero los que vienen atrás se frenan hasta que el otro flujo llegue.`
          : req?.kind === 'field'
            ? `Al marcarlo como bloqueante, ${f.ningun} ${caps.noun.one} va a poder entrar a esta fase sin ese dato cargado. Los que ya están adentro no se tocan, pero los que vienen atrás se frenan hasta que alguien lo cargue.`
            : `Al marcarlo como bloqueante, ${f.ningun} ${caps.noun.one} va a poder entrar a esta fase sin ese documento aprobado. Los que ya están adentro no se tocan, pero los que vienen atrás se frenan hasta que alguien cargue y apruebe el documento de cada uno.`) +
          (impactText ? ` ${impactText}` : ''),
        { title: 'Hacer que bloquee', confirmLabel: 'Sí, que bloquee' },
      )
      if (!ok) {
        return
      }
    }
    runMutation(() => actions.onSetRequirementBlocking(id, isBlocking))
  }

  /**
   * Cambiar la forma no saca de la fase a los que ya están adentro — se evalúa sólo al entrar—, pero de
   * un requisito que BLOQUEA puede dejar a alguien fuera de regla (pedir más archivos, otro formato, un
   * tope menor): H3 lo cuenta antes y pide confirmar sólo si alguien quedaría afuera.
   */
  async function handleEditShape(id: string, input: RequirementShapeInput) {
    const req = selected?.requirements.find((r) => r.id === id)
    if (req?.isBlocking && req.kind === 'document' && selected) {
      const candidate = candidateOf({ ...req, ...input })
      const impact = candidate
        ? await previewImpact(selected.state.id, candidate)
        : null
      if (impact && impact.unmet > 0) {
        const sentence = impactSentence(kind, impact) ?? ''
        const ok = await confirm(
          `Con este formato, ${sentence.charAt(0).toLowerCase()}${sentence.slice(1)} ¿Guardar igual?`,
          { title: 'Cambiar lo que pide', confirmLabel: 'Sí, guardar' },
        )
        if (!ok) {
          return
        }
      }
    }
    runMutation(() => actions.onSetRequirementShape(id, input))
  }

  /**
   * Cambiar el % de un requisito con umbral. Bajarlo no deja a nadie afuera; SUBIRLO en uno que
   * bloquea puede dejar fuera de regla a los que ya están adentro: H3 los cuenta con el % nuevo
   * antes y pide confirmar sólo si alguien quedaría afuera (como «Editar formatos»).
   */
  async function handleSetThreshold(id: string, thresholdPct: number) {
    const req = selected?.requirements.find((r) => r.id === id)
    // Un requisito con umbral siempre lo tiene (el trigger de forma lo exige).
    const current = req?.thresholdPct
    if (!req || current == null) {
      return
    }
    if (req.isBlocking && selected && thresholdPct > current) {
      const candidate = candidateOf({ ...req, thresholdPct })
      const impact = candidate
        ? await previewImpact(selected.state.id, candidate)
        : null
      if (impact && impact.unmet > 0) {
        const sentence = impactSentence(kind, impact) ?? ''
        const ok = await confirm(
          `Con ${formatThresholdPct(thresholdPct)} %, ${sentence.charAt(0).toLowerCase()}${sentence.slice(1)} ¿Guardar igual?`,
          { title: 'Cambiar el mínimo pagado', confirmLabel: 'Sí, guardar' },
        )
        if (!ok) {
          return
        }
      }
    }
    runMutation(() =>
      (actions.onSetRequirementThreshold ?? missingAction)(
        id,
        thresholdPct,
        current,
      ),
    )
  }

  /**
   * Jubilar no rompe nada —`change_vehicle_state()` no mira `is_active`—,
   * pero puede ser sorpresa si nadie ve que N fases lo siguen pidiendo como
   * bloqueante. El confirm sólo aparece cuando hay algo que contar; jubilar
   * un tipo sin uso no necesita frenar a nadie.
   */
  async function handleSetDocumentTypeActive(
    doc: DocumentTypeUsage,
    isActive: boolean,
  ) {
    if (!isActive && (doc.phaseCount > 0 || doc.documentCount > 0)) {
      const ok = await confirm(
        `«${doc.name}» sigue siendo requisito de ${doc.phaseCount} fase${doc.phaseCount === 1 ? '' : 's'}${
          doc.blockingPhaseCount > 0
            ? ` (${doc.blockingPhaseCount} como bloqueante)`
            : ''
        } y tiene ${doc.documentCount} documento${doc.documentCount === 1 ? '' : 's'} cargado${doc.documentCount === 1 ? '' : 's'}. Jubilarlo no cambia nada de eso — esas fases lo van a seguir exigiendo igual —, sólo deja de ofrecerse para requisitos nuevos.`,
        { title: 'Jubilar tipo de documento', confirmLabel: 'Jubilar' },
      )
      if (!ok) {
        return
      }
    }
    runMutation(() =>
      (actions.onSetDocumentTypeActive ?? missingAction)(doc.id, isActive),
    )
  }

  async function handleDeleteDocumentType(doc: DocumentTypeUsage) {
    if (!canDeleteDocumentType(doc)) {
      return
    }

    const ok = await confirm(
      `¿Eliminar «${doc.name}» del catálogo? No lo usa ninguna fase y nunca se cargó un documento de este tipo. Esta acción no se puede deshacer.`,
      { title: 'Eliminar tipo de documento', confirmLabel: 'Eliminar' },
    )
    if (ok) {
      runMutation(() => (actions.onDeleteDocumentType ?? missingAction)(doc.id))
    }
  }

  async function handleSetStateActive(vm: FlowStateVM, isActive: boolean) {
    if (!isActive) {
      const ok = await confirm(
        `¿Jubilar «${vm.state.name}»? Dejará de ofrecerse como destino.${
          vm.vehicles > 0
            ? ` ${f.Los} ${countNoun(kind, vm.vehicles)} que ya ${vm.vehicles === 1 ? 'está' : 'están'} acá conservan esta fase.`
            : ''
        }`,
        { title: 'Jubilar fase', confirmLabel: 'Jubilar' },
      )
      if (!ok) {
        return
      }
    }
    runMutation(() =>
      actions.onUpdate(
        vm.state.id,
        { is_active: isActive },
        vm.state.updated_at,
      ),
    )
  }

  async function handleSetLogisticsPhase(
    vm: FlowStateVM,
    isLogisticsPhase: boolean,
  ) {
    if (!isLogisticsPhase && vm.state.is_logistics_phase && vm.vehicles > 0) {
      const ok = await confirm(
        `¿Sacar «${vm.state.name}» de logística? ${vm.vehicles} vehículo${vm.vehicles === 1 ? '' : 's'} que ${vm.vehicles === 1 ? 'está' : 'están'} acá dejarán de aparecer en La cadena, Medición y los filtros de logística. Su estado no cambia.`,
        {
          title: 'Quitar de logística',
          confirmLabel: 'Quitar de logística',
        },
      )
      if (!ok) {
        return
      }
    }
    runMutation(() =>
      actions.onUpdate(
        vm.state.id,
        { is_logistics_phase: isLogisticsPhase },
        vm.state.updated_at,
      ),
    )
  }

  function handleMoveDocumentType(id: string, direction: 'up' | 'down') {
    const active = documentCatalog.filter((d) => d.isActive)
    const idx = active.findIndex((d) => d.id === id)
    const otherIdx = direction === 'up' ? idx - 1 : idx + 1
    const other = active[otherIdx]
    if (idx === -1 || !other) {
      return
    }
    runMutation(() =>
      (actions.onSwapDocumentTypeOrder ?? missingAction)(id, other.id),
    )
  }

  async function handleRemoveTransition(id: string, name: string) {
    const ok = await confirm(
      `¿Quitar la salida hacia «${name}»? ${f.Los} ${caps.noun.many} que estén en esta fase pierden ese destino.`,
      { title: 'Quitar salida', confirmLabel: 'Quitar' },
    )
    if (ok) {
      runMutation(() => actions.onRemoveTransition(id))
    }
  }

  /**
   * Un solo botón en `FlowInspector` cubre los dos caminos: si
   * `stateDeletionBlockers()` encuentra algo, el confirm ofrece jubilar en su
   * lugar (`is_active = false`, vía `onUpdate` — el `runMutation` genérico
   * alcanza, no hace falta el repintado optimista); si no encuentra nada, el
   * confirm cuenta cuántas transiciones y requisitos se van en cascada antes
   * de borrar de verdad.
   *
   * **La carrera "alguien la usó entre el render y el click"**: si la RPC
   * rechaza el borrado (por ejemplo porque el vehículo entró justo ahora),
   * `deletingId` se limpia para que la fase reaparezca, Y ADEMÁS se llama
   * `router.refresh()` — no sólo en el éxito. Sin el refresh en el rechazo,
   * un rechazo por "ya no existe" (alguien más la borró primero) dejaría la
   * lista mostrando una fase que la base ya no tiene.
   */
  async function handleDeleteState(vm: FlowStateVM) {
    const blockers = stateDeletionBlockers(vm, kind)

    if (blockers.length > 0) {
      const ok = await confirm(
        `No se puede borrar «${vm.state.name}»: ${blockers
          .map((b) => b.label)
          .join(
            ' ',
          )} Podés jubilarla para sacarla de las opciones futuras sin tocar lo ya ocurrido.`,
        { title: 'No se puede borrar', confirmLabel: 'Jubilar en su lugar' },
      )
      if (ok) {
        runMutation(() =>
          actions.onUpdate(
            vm.state.id,
            { is_active: false },
            vm.state.updated_at,
          ),
        )
      }
      return
    }

    const cascade = stateCascade(vm)

    const ok = await confirm(
      `¿Borrar «${vm.state.name}»? No se puede deshacer.${
        cascade.label != null ? ` Con ella se van ${cascade.label}.` : ''
      }`,
      { title: 'Borrar fase', confirmLabel: 'Borrar' },
    )
    if (!ok) {
      return
    }

    setError(null)
    setSelectedId(null)
    setDeletingId(vm.state.id)
    startTransition(async () => {
      const res = await actions.onDelete(vm.state.id)
      if (res.error) {
        setError(res.error)
        setStale(res.conflict === true)
        setDeletingId(null)
        router.refresh()
        return
      }
      setStale(false)
      router.refresh()
    })
  }

  /**
   * Guardar la regla de una transición. Si tras el cambio sólo llegan dueño y
   * admin por esa entrada (o a toda la fase), se avisa ANTES de escribir: el
   * editor ya lo muestra en vivo, y el diálogo es el último freno.
   */
  async function handleSaveTransitionRule(
    vm: FlowStateVM,
    incoming: FlowStateVM['incoming'][number],
    draft: RoleRuleDraft,
  ) {
    const warnings = ownerAdminOnlyWarnings({
      vm,
      grants: data.roleGrants,
      scope: { kind: 'transition', transitionId: incoming.transitionId },
      draft,
    })
    if (warnings.length > 0) {
      const ok = await confirm(warnings.join(' '), {
        title: 'Sólo dueño y admin',
        confirmLabel: 'Guardar igual',
      })
      if (!ok) {
        return
      }
    }
    const current = transitionRule(vm.state, incoming, data.roleGrants)
    runMutation(() =>
      (actions.onSetTransitionRoles ?? missingAction)(
        incoming.transitionId,
        withAdvisor(current.baseRoles, draft.advisor),
        draft.roleIds,
      ),
    )
  }

  /**
   * Volver a «usar la regla de la fase»: antes de confirmar se dice qué cambia
   * para el asesor y para los roles adicionales de la transición.
   */
  async function handleRevertTransitionRule(
    vm: FlowStateVM,
    incoming: FlowStateVM['incoming'][number],
  ) {
    const impact = revertImpact({ vm, incoming, grants: data.roleGrants })
    const ok = await confirm(
      `Esta transición va a dejar de tener lista propia y a seguir la regla de la fase «${vm.state.name}». ${impact.lines.join(' ')}`,
      {
        title: 'Usar la regla de la fase',
        confirmLabel: 'Usar la regla de la fase',
      },
    )
    if (ok) {
      runMutation(() =>
        (actions.onSetTransitionRoles ?? missingAction)(
          incoming.transitionId,
          null,
          [],
        ),
      )
    }
  }

  async function handleSavePhaseRule(vm: FlowStateVM, draft: RoleRuleDraft) {
    const warnings = ownerAdminOnlyWarnings({
      vm,
      grants: data.roleGrants,
      scope: { kind: 'phase' },
      draft,
    })
    if (warnings.length > 0) {
      const ok = await confirm(warnings.join(' '), {
        title: 'Sólo dueño y admin',
        confirmLabel: 'Guardar igual',
      })
      if (!ok) {
        return
      }
    }
    const current = phaseRule(vm.state, data.roleGrants)
    runMutation(() =>
      actions.onSetStateRoleRule(
        vm.state.id,
        {
          ...(hasAdvisor(vm.state.allowed_roles) !== draft.advisor
            ? { allowedRoles: withAdvisor(current.baseRoles, draft.advisor) }
            : {}),
          roleIds: draft.roleIds,
        },
        vm.state.updated_at,
      ),
    )
  }

  /**
   * La regla de una fase de repuestos o de China (§4.3, §6.3): sólo roles, sin enum ni
   * exención. Si la fase queda restringida a roles que nadie con
   * la clave de mover (`parts.item.advance`, `china.unit.advance`) tiene, se avisa ANTES de escribir —el editor ya lo
   * muestra en vivo— porque guardarla así deja la fase sin nadie que pueda
   * llegar a ella.
   */
  async function handleSavePartPhaseRule(
    vm: FlowStateVM,
    draft: RoleRuleDraft,
  ) {
    const warning = nobodyCanMoveMessage({
      stateName: vm.state.name,
      roleIds: draft.roleIds,
      grants: data.roleGrants,
      flow: kind === 'china' ? 'china' : 'parts',
    })
    if (warning) {
      const ok = await confirm(warning, {
        title: 'Nadie puede mover hasta acá',
        confirmLabel: 'Guardar igual',
      })
      if (!ok) {
        return
      }
    }
    runMutation(() =>
      actions.onSetStateRoleRule(vm.state.id, { roleIds: draft.roleIds }),
    )
  }

  /**
   * Encender o apagar una regla. La demora es la única que cambia lo que pasa
   * mañana sin tocar ninguna fase —empieza o deja de avisar, y de contar
   * «trabados» en el dashboard y en Medición—, así que se dice antes de
   * confirmar. Las otras tres muestran u ocultan una sección del inspector y se
   * aplican directo (apagarlas con fases marcadas lo rechaza la base).
   *
   * La de China (D1) no es la de USA: no hay cifras de «trabados» que vuelvan ni que se vayan (el
   * dashboard y Medición son de USA) y no avisa a dueño y admin por rol sino a quien puede mover
   * la unidad desde su fase.
   */
  async function handleToggleRule(rule: FlowRule, enabled: boolean) {
    if (rule === 'stale_alert') {
      const ok = await confirm(
        kind === 'china'
          ? enabled
            ? 'Desde mañana el sistema avisa de las unidades China que pasen más días de los esperados en una fase que no sea final —el umbral de cada fase o, si no tiene, el de configuración—. El aviso le llega a quien puede mover la unidad desde esa fase: quien tiene «Mover unidades China de fase» y un rol de alguna fase a la que puede pasar. Una fase sin salida no avisa a nadie.'
            : 'El sistema deja de avisar cuando una unidad China se atrasa. No se pierde nada: los umbrales de cada fase quedan guardados.'
          : enabled
            ? 'Desde mañana el sistema avisa a dueño y admin de los vehículos que pasen más días de los esperados en una fase de logística —el umbral de cada fase o, si no tiene, el de configuración— y vuelven las cifras de «trabados» al dashboard y a Medición.'
            : 'El sistema deja de avisar cuando un vehículo se atrasa, y desaparecen las cifras de «trabados» del dashboard y de Medición. No se pierde nada: los umbrales de cada fase quedan guardados.',
        {
          title: `${enabled ? 'Encender' : 'Apagar'} ${FLOW_RULE_META[rule].noun}`,
          confirmLabel: enabled ? 'Encender' : 'Apagar',
        },
      )
      if (!ok) {
        return
      }
    }
    runMutation(() =>
      (actions.onSetFlowRule ?? missingAction)(
        rule,
        enabled,
        settings?.updatedAt ?? null,
      ),
    )
  }

  /**
   * Elegir la fase de llegada del vehículo (B5) desde «Conexiones». Marcar una fase
   * desmarca la que contaba hoy en la misma operación (lo hace la RPC); «Ninguna»
   * desmarca la actual. Es la misma escritura que hacía la casilla del inspector.
   */
  function handleSetArrival(stateId: string | null) {
    const target = stateId ?? model.connections.arrivalState?.state.id ?? null
    if (!target) {
      return
    }
    runMutation(() =>
      actions.onUpdate(
        target,
        { counts_as_parts_arrival: stateId != null },
        model.byId.get(target)?.state.updated_at,
      ),
    )
  }

  /** Elegir o vaciar la fase de llegada para el cliente (H19), desde «Reglas». */
  function handleSetClientArrival(stateId: string | null) {
    runMutation(() =>
      (actions.onSetFlowClientArrival ?? missingAction)(
        stateId,
        settings?.updatedAt ?? null,
      ),
    )
  }

  // Las fases del otro flujo a las que se puede esperar (E3): sólo las activas (a una
  // jubilada no llega nadie nuevo) y sólo donde la pantalla sabe escribirlas. Repuestos mira a
  // dos flujos (USA y China, C6): se agrupan por flujo, en el orden de las pestañas, y dentro de
  // cada uno por orden de fase; con uno solo es el orden de siempre.
  const waitOffer =
    canWrite && actions.onAddWait != null && data.connections
      ? offerOf(data.connections)
      : null

  function handleCreate(fd: FormData) {
    setError(null)
    startTransition(async () => {
      const res = await actions.onCreate(fd)
      if (res.error) {
        setError(res.error)
        return
      }
      setNewStateOpen(false)
      router.refresh()
    })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          options={VIEWS}
          value={view}
          onChange={(v) => setView(v as View)}
          size="sm"
          ariaLabel="Vista de la configuración del flujo"
        />
        <div className="flex flex-wrap items-center gap-2">
          {caps.documentCatalog === 'modal' ? (
            <button
              type="button"
              onClick={() => setCatalogOpen(true)}
              className="btn btn-ghost btn-sm"
            >
              <BookText size={15} /> Catálogo de documentos
            </button>
          ) : (
            documentCatalogHref && (
              <Link href={documentCatalogHref} className="btn btn-ghost btn-sm">
                <BookText size={15} /> Catálogo de documentos
              </Link>
            )
          )}
          {caps.customsDeclaration &&
            data.expenseCategories &&
            actions.onSetExpenseCategoryPurpose && (
              <button
                type="button"
                onClick={() => setExpenseCatalogOpen(true)}
                className="btn btn-ghost btn-sm"
              >
                <Receipt size={15} /> Categorías de gasto
              </button>
            )}
          {canWrite ? (
            <button
              type="button"
              onClick={() => setNewStateOpen(true)}
              className="btn btn-copper btn-sm"
            >
              <Plus size={15} /> Nueva fase
            </button>
          ) : (
            <span className="badge badge-copper">
              <Eye size={12} /> Solo lectura
            </span>
          )}
        </div>
      </div>

      {!canWrite && (
        <p className="m-0 text-[12.5px] leading-relaxed text-(--color-ink-faint)">
          Podés ver cómo está armado el flujo —es lo que explica por qué un{' '}
          {caps.noun.one} está trabado— pero configurarlo pide el permiso de
          configurar el flujo de{' '}
          {kind === 'parts' ? 'repuestos' : FLOW_LABEL[kind]}.
        </p>
      )}

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2.5 rounded-xl border border-(--color-rust-ink)/30 bg-(--color-rust-soft) px-3.5 py-2.5"
        >
          <TriangleAlert
            size={15}
            className="flex-none text-(--color-rust-ink)"
          />
          <p className="m-0 min-w-0 flex-1 text-[12.5px] text-(--color-rust-ink)">
            {error}
          </p>
          {stale && (
            <button
              type="button"
              onClick={() => {
                setError(null)
                setStale(false)
                router.refresh()
              }}
              className="btn btn-ghost btn-sm"
            >
              <RotateCw size={13} /> Recargar
            </button>
          )}
        </div>
      )}

      {settings && (
        <FlowSettingsPanel
          kind={kind}
          rules={rules}
          states={data.states}
          canWrite={canWrite && actions.onSetFlowRule != null}
          busy={pending}
          onToggle={(rule, enabled) => {
            void handleToggleRule(rule, enabled)
          }}
          {...(transport
            ? {
                transport: {
                  data: transport,
                  canWrite: canWrite && actions.onSetFlowTransportOffer != null,
                  onEdit: () => setTransportOpen(true),
                },
              }
            : {})}
          connections={{
            data: model.connections,
            states: data.states,
            canWrite,
            viewableFlows,
            onSelectState: setSelectedId,
            onSetArrival: handleSetArrival,
          }}
          {...(clientArrivalStateId !== undefined
            ? {
                clientArrival: {
                  stateId: clientArrivalStateId,
                  states: data.states,
                  canWrite: canWrite && actions.onSetFlowClientArrival != null,
                  onSet: handleSetClientArrival,
                },
              }
            : {})}
        />
      )}

      {transport && transportOpen && actions.onSetFlowTransportOffer && (
        <FlowTransportModal
          kind={kind}
          data={transport}
          onClose={() => setTransportOpen(false)}
          onSave={(offer) =>
            (actions.onSetFlowTransportOffer ?? missingAction)(
              offer,
              settings?.updatedAt ?? null,
            )
          }
        />
      )}

      <FlowChecks checks={model.checks} onOpenPhase={setSelectedId} />

      {view === 'historial' ? (
        <FlowHistory rows={audit} />
      ) : (
        <div className="relative">
          <div className="min-w-0 lg:pr-[360px]">
            {view === 'camino' ? (
              <FlowChain
                kind={kind}
                rules={rules}
                model={model}
                selectedId={selectedId}
                showRequirements
                onSelect={setSelectedId}
              />
            ) : (
              <FlowList
                kind={kind}
                rules={rules}
                chain={chainOrdered}
                exits={exitsOrdered}
                retired={retiredOrdered}
                canWrite={canWrite}
                reordering={pending}
                selectedId={selectedId}
                onSelect={setSelectedId}
                onReorderPreview={handleReorderPreview}
                onReorderCommit={handleReorderCommit}
              />
            )}
          </div>

          <div className="mt-3 lg:absolute lg:top-0 lg:right-0 lg:mt-0 lg:w-[344px]">
            <FlowInspector
              kind={kind}
              rules={rules}
              vm={selected}
              model={model}
              documentTypes={data.documentTypes}
              roleGrants={data.roleGrants}
              canWrite={canWrite}
              busy={pending}
              showUsa={showUsa}
              staleDefaultDays={data.staleDefaultDays}
              documentCatalogHref={documentCatalogHref}
              waitOffer={waitOffer}
              viewableFlows={viewableFlows}
              outOfRule={
                selected ? (data.outOfRule?.[selected.state.id] ?? null) : null
              }
              outOfRuleVisibility={data.outOfRuleVisibility ?? 'all'}
              {...(actions.onPreviewImpact
                ? { onPreviewImpact: previewImpact }
                : {})}
              {...(actions.onAddWait
                ? {
                    onAddWait: (stateId: string, waitStateId: string) =>
                      runMutation(() =>
                        (actions.onAddWait ?? missingAction)(
                          stateId,
                          waitStateId,
                        ),
                      ),
                  }
                : {})}
              {...(actions.onSetCustomsWindow
                ? {
                    onSetCustomsWindow: (
                      stateId: string,
                      allows: boolean,
                      expectedUpdatedAt: string,
                    ) =>
                      runMutation(() =>
                        (actions.onSetCustomsWindow ?? missingAction)(
                          stateId,
                          allows,
                          expectedUpdatedAt,
                        ),
                      ),
                  }
                : {})}
              {...(actions.onSetContainerWindow
                ? {
                    onSetContainerWindow: (
                      stateId: string,
                      allows: boolean,
                      expectedUpdatedAt: string,
                    ) =>
                      runMutation(() =>
                        (actions.onSetContainerWindow ?? missingAction)(
                          stateId,
                          allows,
                          expectedUpdatedAt,
                        ),
                      ),
                  }
                : {})}
              onClear={() => setSelectedId(null)}
              onUpdate={(id, patch) =>
                runMutation(() =>
                  actions.onUpdate(
                    id,
                    patch,
                    model.byId.get(id)?.state.updated_at,
                  ),
                )
              }
              onSetActive={(vm, isActive) => {
                void handleSetStateActive(vm, isActive)
              }}
              onSetLogisticsPhase={(vm, isLogisticsPhase) => {
                void handleSetLogisticsPhase(vm, isLogisticsPhase)
              }}
              onAddTransition={(fromId, toId) =>
                runMutation(() => actions.onAddTransition(fromId, toId))
              }
              onRemoveTransition={(id) => {
                const target = selected?.outgoing.find(
                  (o) => o.transitionId === id,
                )
                void handleRemoveTransition(id, target?.state.name ?? '')
              }}
              onDeleteState={(vm) => {
                void handleDeleteState(vm)
              }}
              onAddRequirement={(stateId, input) =>
                runMutation(() => actions.onAddRequirement(stateId, input))
              }
              onSetRequirementBlocking={(id, isBlocking) => {
                void handleSetBlocking(id, isBlocking)
              }}
              onSetRequirementShape={handleEditShape}
              {...(actions.onSetRequirementThreshold
                ? {
                    onSetRequirementThreshold: (id: string, pct: number) => {
                      void handleSetThreshold(id, pct)
                    },
                  }
                : {})}
              onRemoveRequirement={(r) => {
                void handleRemoveRequirement(r)
              }}
              onRenameDocumentType={(id, name) =>
                runMutation(() =>
                  (actions.onRenameDocumentType ?? missingAction)(id, name),
                )
              }
              onSavePhaseRule={(vm, draft) => {
                void (caps.roleRule === 'phase'
                  ? handleSavePartPhaseRule(vm, draft)
                  : handleSavePhaseRule(vm, draft))
              }}
              onSaveTransitionRule={(vm, incoming, draft) => {
                void handleSaveTransitionRule(vm, incoming, draft)
              }}
              onRevertTransitionRule={(vm, incoming) => {
                void handleRevertTransitionRule(vm, incoming)
              }}
            />
          </div>
        </div>
      )}

      {canWrite && (
        <NewStateForm
          open={newStateOpen}
          busy={pending}
          error={error}
          nextSortOrder={
            Math.max(0, ...data.states.map((s) => s.sort_order)) + 10
          }
          onClose={() => setNewStateOpen(false)}
          onSubmit={handleCreate}
        />
      )}

      <DocumentCatalogModal
        open={catalogOpen && caps.documentCatalog === 'modal'}
        documentTypes={documentCatalog}
        canWrite={canWriteCatalog}
        busy={pending}
        error={error}
        onClose={() => setCatalogOpen(false)}
        onCreate={(name, description) =>
          runMutation(() =>
            (actions.onCreateDocumentType ?? missingAction)(name, description),
          )
        }
        onSetActive={(doc, isActive) => {
          void handleSetDocumentTypeActive(doc, isActive)
        }}
        onMove={handleMoveDocumentType}
        onDelete={(doc) => {
          void handleDeleteDocumentType(doc)
        }}
        purposeById={Object.fromEntries(
          data.documentTypes.map((d) => [d.id, d.purpose_key]),
        )}
        {...(actions.onSetDocumentTypePurpose
          ? {
              onSetPurpose: (doc: { id: string }, purpose: string | null) =>
                runMutation(() =>
                  (actions.onSetDocumentTypePurpose ?? missingAction)(
                    doc.id,
                    purpose,
                  ),
                ),
            }
          : {})}
        {...(actions.onSetDocumentTypeExpiry
          ? {
              onSetExpiry: (
                doc: { id: string; updatedAt: string },
                choice: {
                  mode: 'renew' | 'request' | null
                  validityDays: number | null
                  warnDays: number | null
                },
              ) =>
                runMutation(() =>
                  (actions.onSetDocumentTypeExpiry ?? missingAction)(
                    doc.id,
                    choice.mode,
                    choice.validityDays,
                    choice.warnDays,
                    doc.updatedAt,
                  ),
                ),
            }
          : {})}
        stale={stale}
        onReload={() => {
          setError(null)
          setStale(false)
          router.refresh()
        }}
      />

      {caps.customsDeclaration && data.expenseCategories && (
        <ExpenseCategoriesModal
          open={expenseCatalogOpen}
          categories={data.expenseCategories}
          canWrite={canWriteCatalog}
          busy={pending}
          error={error}
          onClose={() => setExpenseCatalogOpen(false)}
          onSetPurpose={(category, purpose) =>
            runMutation(() =>
              (actions.onSetExpenseCategoryPurpose ?? missingAction)(
                category.id,
                purpose,
              ),
            )
          }
        />
      )}

      {dialog}
    </div>
  )
}
