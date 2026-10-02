'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { BookText, Eye, Plus, RotateCw, TriangleAlert } from 'lucide-react'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  applyOrderOverride,
  buildDocumentTypeCatalog,
  buildFlowModel,
  canDeleteDocumentType,
  requirementName,
  stateDeletionBlockers,
  type DocumentTypeUsage,
  type FlowGroup,
  type FlowRequirement,
  type FlowStateVM,
} from '@/features/configuracion/lib/flow-model'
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
  hasAdvisor,
  ownerAdminOnlyWarnings,
  phaseRule,
  revertImpact,
  transitionRule,
  withAdvisor,
  type RoleRuleDraft,
} from '@/features/configuracion/lib/flow-role-rules'
import type { UserRole } from '@/types/database'
import { DocumentCatalogModal } from './document-catalog-modal'
import { FlowChain } from './flow-chain'
import { FlowChecks } from './flow-checks'
import { FlowHistory } from './flow-history'
import { FlowInspector } from './flow-inspector'
import { FlowList } from './flow-list'
import { NewStateForm } from './new-state-form'

type ActionResult = { ok?: boolean; error?: string }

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
   * adicionales (reemplazo completo).
   */
  onSetTransitionRoles: (
    id: string,
    allowedRoles: UserRole[] | null,
    roleIds: string[],
  ) => Promise<ActionResult>
  /** La regla de roles de una fase: roles adicionales y, si cambió, el enum. */
  onSetStateRoleRule: (
    stateId: string,
    rule: { allowedRoles?: UserRole[]; roleIds: string[] },
    expectedUpdatedAt?: string,
  ) => Promise<ActionResult>
  /** Borrado real (`delete_vehicle_state`) — sólo tiene efecto si la fase nunca se usó. */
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
  onRemoveRequirement: (id: string) => Promise<ActionResult>
  onRenameDocumentType: (id: string, name: string) => Promise<ActionResult>
  /**
   * `orderedIds` es UN grupo (cadena, salidas o jubilados), nunca las 24
   * fases — ver el comentario de archivo de `reorderStates`.
   */
  onReorder: (
    orderedIds: string[],
    expectedUpdatedAt?: string,
  ) => Promise<ActionResult>
  onCreateDocumentType: (
    name: string,
    description?: string,
  ) => Promise<ActionResult>
  onSetDocumentTypeActive: (
    id: string,
    isActive: boolean,
  ) => Promise<ActionResult>
  onSwapDocumentTypeOrder: (idA: string, idB: string) => Promise<ActionResult>
  onDeleteDocumentType: (id: string) => Promise<ActionResult>
}

export function FlujosScreen({
  data,
  audit,
  canWrite,
  canWriteCatalog,
  showUsa,
  actions,
}: {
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
  actions: FlujosActions
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [pending, startTransition] = useTransition()

  const [view, setView] = useState<View>('camino')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [newStateOpen, setNewStateOpen] = useState(false)
  const [catalogOpen, setCatalogOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [stale, setStale] = useState(false)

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
      }),
    [data, deletingId],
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
   * rechaza (40001 por lista vieja, o cualquier otro error), el override se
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
        setStale(/cambió en otra pestaña/i.test(res.error))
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
        setStale(/cambió en otra pestaña/i.test(res.error))
        return
      }
      setStale(false)
      router.refresh()
    })
  }

  async function handleRemoveRequirement(r: FlowRequirement) {
    const name = requirementName(r)
    const ok = await confirm(
      r.isBlocking
        ? `«${name}» hoy bloquea la entrada a esta fase. Al quitarlo, los vehículos van a poder entrar sin ${
            r.kind === 'document' ? 'ese documento' : 'ese dato'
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
      const ok = await confirm(
        req?.kind === 'field'
          ? 'Al marcarlo como bloqueante, ningún vehículo va a poder entrar a esta fase sin ese dato cargado. Los que ya están adentro no se tocan, pero los que vienen atrás se frenan hasta que alguien lo cargue.'
          : 'Al marcarlo como bloqueante, ningún vehículo va a poder entrar a esta fase sin ese documento aprobado. Los que ya están adentro no se tocan, pero los que vienen atrás se frenan hasta que alguien cargue y apruebe el documento de cada uno.',
        { title: 'Hacer que bloquee', confirmLabel: 'Sí, que bloquee' },
      )
      if (!ok) {
        return
      }
    }
    runMutation(() => actions.onSetRequirementBlocking(id, isBlocking))
  }

  /** Cambiar la forma no saca de la fase a los vehículos que ya están adentro — se evalúa sólo al entrar. */
  function handleEditShape(id: string, input: RequirementShapeInput) {
    runMutation(() => actions.onSetRequirementShape(id, input))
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
    runMutation(() => actions.onSetDocumentTypeActive(doc.id, isActive))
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
      runMutation(() => actions.onDeleteDocumentType(doc.id))
    }
  }

  async function handleSetStateActive(vm: FlowStateVM, isActive: boolean) {
    if (!isActive) {
      const ok = await confirm(
        `¿Jubilar «${vm.state.name}»? Dejará de ofrecerse como destino.${
          vm.vehicles > 0
            ? ` Los ${vm.vehicles} vehículo${vm.vehicles === 1 ? '' : 's'} que ya están acá conservan esta fase.`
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
    runMutation(() => actions.onSwapDocumentTypeOrder(id, other.id))
  }

  async function handleRemoveTransition(id: string, name: string) {
    const ok = await confirm(
      `¿Quitar la salida hacia «${name}»? Los vehículos que estén en esta fase pierden ese destino.`,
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
    const blockers = stateDeletionBlockers(vm)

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

    const transitionsCount = vm.incoming.length + vm.outgoing.length
    const requirementsCount = vm.requirements.length
    const cascadeParts = [
      transitionsCount > 0
        ? `${transitionsCount} transición${transitionsCount === 1 ? '' : 'es'}`
        : null,
      requirementsCount > 0
        ? `${requirementsCount} requisito${requirementsCount === 1 ? '' : 's'} de documento`
        : null,
    ].filter((p): p is string => p != null)

    const ok = await confirm(
      `¿Borrar «${vm.state.name}»? No se puede deshacer.${
        cascadeParts.length > 0
          ? ` Se van a borrar también ${cascadeParts.join(' y ')} asociados.`
          : ''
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
        setStale(/cambió en otra pestaña/i.test(res.error))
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
      actions.onSetTransitionRoles(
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
        actions.onSetTransitionRoles(incoming.transitionId, null, []),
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
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCatalogOpen(true)}
            className="btn btn-ghost btn-sm"
          >
            <BookText size={15} /> Catálogo de documentos
          </button>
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
          Podés ver cómo está armado el flujo —es lo que explica por qué un
          vehículo está trabado— pero configurarlo queda en el rol dueño.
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

      <FlowChecks checks={model.checks} />

      {view === 'historial' ? (
        <FlowHistory rows={audit} />
      ) : (
        <div className="relative">
          <div className="min-w-0 lg:pr-[360px]">
            {view === 'camino' ? (
              <FlowChain
                model={model}
                selectedId={selectedId}
                showRequirements
                onSelect={setSelectedId}
              />
            ) : (
              <FlowList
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
              vm={selected}
              model={model}
              documentTypes={data.documentTypes}
              roleGrants={data.roleGrants}
              canWrite={canWrite}
              busy={pending}
              showUsa={showUsa}
              staleDefaultDays={data.staleDefaultDays}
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
              onRemoveRequirement={(r) => {
                void handleRemoveRequirement(r)
              }}
              onRenameDocumentType={(id, name) =>
                runMutation(() => actions.onRenameDocumentType(id, name))
              }
              onSavePhaseRule={(vm, draft) => {
                void handleSavePhaseRule(vm, draft)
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
        open={catalogOpen}
        documentTypes={documentCatalog}
        canWrite={canWriteCatalog}
        busy={pending}
        error={error}
        onClose={() => setCatalogOpen(false)}
        onCreate={(name, description) =>
          runMutation(() => actions.onCreateDocumentType(name, description))
        }
        onSetActive={(doc, isActive) => {
          void handleSetDocumentTypeActive(doc, isActive)
        }}
        onMove={handleMoveDocumentType}
        onDelete={(doc) => {
          void handleDeleteDocumentType(doc)
        }}
      />

      {dialog}
    </div>
  )
}
