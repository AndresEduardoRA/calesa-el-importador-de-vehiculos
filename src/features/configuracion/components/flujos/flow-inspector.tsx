'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  ArrowDownLeft,
  ArrowUpRight,
  BellRing,
  Car,
  ChevronDown,
  Container,
  FileStack,
  GitBranch,
  Globe,
  Hourglass,
  Lock,
  MousePointerClick,
  Package,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import { ColorPicker } from '@/components/ui/color-picker'
import { cn } from '@/lib/utils'
import {
  checkPhaseColor,
  PHASE_PRESET_COLORS,
} from '@/features/configuracion/lib/flow-color'
import {
  countNoun,
  FLOW_LABEL,
  FLOW_STRUCTURE,
  nounForms,
  flowDisplayOrder,
  flowPhaseHref,
  stateCascade,
  stateDeletionBlockers,
  type FlowKind,
  type FlowModel,
  type FlowStateRef,
  type FlowStateVM,
  type FlowRequirement,
} from '@/features/configuracion/lib/flow-model'
import {
  resolveFlowRules,
  type FlowRules,
} from '@/features/configuracion/lib/flow-rules'
import type {
  AddRequirementInput,
  RequirementShapeInput,
} from '@/features/configuracion/actions/state-requirement-actions'
import type { UpdateStatePatch } from './flujos-screen'
import { PartRoleRuleSection } from './part-role-rule-section'
import { RoleRuleSection } from './role-rule-section'
import type {
  FlowRoleGrants,
  RoleRuleDraft,
} from '@/features/configuracion/lib/flow-role-rules'
import { StateRequirementsSection } from './state-requirements-section'
import { OutOfRuleSection } from './out-of-rule-section'
import type {
  OutOfRuleVisibility,
  PhaseOutOfRule,
} from '@/lib/phase-out-of-rule'
import type {
  RequirementCandidate,
  RequirementImpact,
} from '@/features/configuracion/lib/phase-out-of-rule'
import type { DocumentType } from '@/types/database'

export function FlowInspector({
  kind = 'usa',
  rules = resolveFlowRules(kind),
  vm,
  model,
  documentTypes,
  roleGrants,
  canWrite,
  busy,
  showUsa,
  staleDefaultDays,
  documentCatalogHref = null,
  waitOffer = null,
  viewableFlows = [],
  outOfRule = null,
  outOfRuleVisibility = 'all',
  onPreviewImpact,
  onAddWait,
  onSetContainerWindow,
  onSetCustomsWindow,
  onClear,
  onUpdate,
  onSetActive,
  onSetLogisticsPhase,
  onAddTransition,
  onRemoveTransition,
  onDeleteState,
  onAddRequirement,
  onSetRequirementBlocking,
  onSetRequirementShape,
  onSetRequirementThreshold,
  onRemoveRequirement,
  onRenameDocumentType,
  onSavePhaseRule,
  onSaveTransitionRule,
  onRevertTransitionRule,
}: {
  /**
   * El flujo (§1.3): decide el cableado (cómo se mueve, qué datos evalúa, dónde
   * vive su catálogo de documentos). Los roles de repuestos son sólo por fase.
   */
  kind?: FlowKind
  /**
   * Las reglas VIGENTES del flujo (§4): decide qué secciones existen —
   * participación en logística, alerta por demora, vitrina y portal—. Salen de
   * `flow_settings`; sin fila, las de hoy.
   */
  rules?: FlowRules
  vm: FlowStateVM | null
  model: FlowModel
  documentTypes: DocumentType[]
  /** Roles adicionales concedidos en fases y transiciones (A7) y los que se pueden ofrecer. */
  roleGrants: FlowRoleGrants
  canWrite: boolean
  busy: boolean
  /** Umbral global que se aplica cuando la fase no tiene uno propio. */
  staleDefaultDays: number
  /**
   * `web_settings.show_usa`. Marcar una fase como vitrina con el interruptor
   * global apagado no hace nada visible, y eso hay que decirlo acá — es el
   * único lugar donde se toma esta decisión.
   */
  showUsa: boolean
  /** A dónde mandar para cargar tipos de documento cuando el catálogo no está acá (repuestos). */
  documentCatalogHref?: string | null
  /**
   * Las fases del otro flujo a las que una fase de éste puede esperar (E3, §3.7), ya sin
   * las jubiladas. `null` = este flujo no ofrece esperas desde acá.
   */
  waitOffer?: { flow: FlowKind; states: readonly FlowStateRef[] } | null
  /** Los flujos cuya pestaña puede ver quien mira: sólo a ésos se les ofrece el enlace. */
  viewableFlows?: readonly FlowKind[]
  /** Quiénes están fuera de regla en la fase elegida (H3): la lista que calculó la base, sólo con lo que quien mira ve. */
  outOfRule?: PhaseOutOfRule | null
  /** Cuánto de la fase ve quien mira (H3): si no ve a todos, «Fuera de regla» lo dice. Sin esto, todo. */
  outOfRuleVisibility?: OutOfRuleVisibility
  /**
   * El «¿cuántos quedarían fuera de regla?» (H3) de un requisito de ESTA fase —existente o por agregar—,
   * que calcula la base. `null` si no se pudo calcular. Sin esto el inspector no cuenta nada.
   */
  onPreviewImpact?: (
    stateId: string,
    candidate: RequirementCandidate,
  ) => Promise<RequirementImpact | null>
  onAddWait?: (stateId: string, waitStateId: string) => void
  /**
   * Encender o apagar «Se puede asignar contenedor» en la fase (H9, `set_phase_container_window`),
   * con el `updated_at` de la fase que se leyó. Sin esto la sección existe pero es de sólo lectura.
   */
  onSetContainerWindow?: (
    stateId: string,
    allows: boolean,
    expectedUpdatedAt: string,
  ) => void
  /**
   * Encender o apagar «Se puede meter o sacar de una declaración» en la fase (H8,
   * `set_phase_customs_window`). Sólo USA. Sin esto la sección es de sólo lectura.
   */
  onSetCustomsWindow?: (
    stateId: string,
    allows: boolean,
    expectedUpdatedAt: string,
  ) => void
  onClear: () => void
  onUpdate: (id: string, patch: UpdateStatePatch) => void
  onSetActive: (vm: FlowStateVM, isActive: boolean) => void
  onSetLogisticsPhase: (vm: FlowStateVM, isLogisticsPhase: boolean) => void
  onAddTransition: (fromId: string, toId: string) => void
  onRemoveTransition: (id: string) => void
  onDeleteState: (vm: FlowStateVM) => void
  onAddRequirement: (stateId: string, input: AddRequirementInput) => void
  onSetRequirementBlocking: (id: string, isBlocking: boolean) => void
  onSetRequirementShape: (id: string, input: RequirementShapeInput) => void
  /** Cambiar el % de un requisito con umbral (sólo USA). Sin esto la tarjeta no ofrece «Cambiar %». */
  onSetRequirementThreshold?: (id: string, thresholdPct: number) => void
  onRemoveRequirement: (r: FlowRequirement) => void
  onRenameDocumentType: (id: string, name: string) => void
  onSavePhaseRule: (vm: FlowStateVM, draft: RoleRuleDraft) => void
  onSaveTransitionRule: (
    vm: FlowStateVM,
    incoming: FlowStateVM['incoming'][number],
    draft: RoleRuleDraft,
  ) => void
  onRevertTransitionRule: (
    vm: FlowStateVM,
    incoming: FlowStateVM['incoming'][number],
  ) => void
}) {
  const [addingTarget, setAddingTarget] = useState('')
  /**
   * Mensaje del último color rechazado por el picker (contraste insuficiente
   * o muy parecido a la fase de al lado). Se guarda con el id de la fase para
   * no arrastrarlo a otra selección sin necesidad de un efecto de reseteo.
   */
  const [colorRejection, setColorRejection] = useState<{
    stateId: string
    message: string
  } | null>(null)

  if (!vm) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-(--color-line-strong) px-5 py-8 text-center">
        <MousePointerClick size={22} className="text-(--color-ink-faint)" />
        <p className="m-0 text-[13.5px] font-medium text-(--color-ink)">
          Elegí una fase
        </p>
        <p className="m-0 text-[12.5px] leading-relaxed text-(--color-ink-faint)">
          Clic en cualquier fase del camino para ver qué pide para entrar, de
          dónde llega y hacia dónde va.
        </p>
      </div>
    )
  }

  const { state } = vm
  const caps = FLOW_STRUCTURE[kind]
  const CountIcon = kind === 'parts' ? Package : Car
  const f = nounForms(kind)
  const deleteBlockers = stateDeletionBlockers(vm, kind)
  const cascade = stateCascade(vm)
  const taken = new Set(vm.outgoing.map((o) => o.state.id))
  taken.add(state.id)
  const candidates = [...model.chain, ...model.exits].filter(
    (c) => !taken.has(c.state.id),
  )

  // Vecinas en el orden mostrado (`flowDisplayOrder`, el mismo criterio que
  // arma la vista Lista): son las que importan para "dos fases contiguas con
  // colores casi iguales", no las 24 fases del catálogo.
  const displayOrder = flowDisplayOrder(model)
  const ownIndex = displayOrder.findIndex((v) => v.state.id === state.id)
  const neighborColors = [
    displayOrder[ownIndex - 1],
    displayOrder[ownIndex + 1],
  ]
    .filter((v): v is FlowStateVM => v != null)
    .map((v) => ({ name: v.state.name, color: v.state.color }))

  const colorCheck = (hex: string) =>
    checkPhaseColor(hex, neighborColors) === null
  const currentColorIssue = checkPhaseColor(state.color, neighborColors)
  const colorWarning =
    colorRejection?.stateId === state.id ? colorRejection.message : null

  return (
    <div className="overflow-hidden rounded-2xl border border-(--color-line) bg-(--color-surface)">
      <header className="flex items-center gap-2 border-b border-(--color-line) px-4 py-3">
        <span
          className="h-2.5 w-2.5 flex-none rounded-full"
          style={{ background: state.color }}
        />
        <h2 className="m-0 min-w-0 flex-1 truncate text-[14.5px] font-semibold text-(--color-ink)">
          {state.name}
        </h2>
        <button type="button" onClick={onClear} aria-label="Cerrar">
          <X size={14} className="text-(--color-ink-faint)" />
        </button>
      </header>

      <div className="flex items-center gap-2.5 bg-(--color-copper-soft) px-4 py-3">
        <CountIcon size={15} className="flex-none text-(--color-copper-ink)" />
        <p className="m-0 text-[12.5px] leading-relaxed text-(--color-ink-soft)">
          {vm.vehicles === 0 ? (
            <>
              No hay {f.ningun} {caps.noun.one} acá ahora.
            </>
          ) : (
            <>
              <strong>
                {vm.vehicles}{' '}
                {vm.vehicles === 1
                  ? `${caps.noun.one} está`
                  : `${caps.noun.many} están`}{' '}
                acá ahora.
              </strong>{' '}
              Lo que cambies los afecta.
            </>
          )}
        </p>
      </div>

      <section className="px-4 py-3.5">
        <h3 className="m-0 mb-2.5 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
          Cómo se llama y se ve
        </h3>
        {canWrite ? (
          <>
            <input
              key={`${state.id}-${state.updated_at}`}
              defaultValue={state.name}
              onBlur={(e) => {
                const value = e.target.value.trim()
                if (value && value !== state.name) {
                  onUpdate(state.id, { name: value })
                }
              }}
              className="input mb-2.5"
              aria-label="Nombre de la fase"
            />
            <textarea
              key={`${state.id}-description-${state.updated_at}`}
              defaultValue={state.description ?? ''}
              onBlur={(e) => {
                const value = e.target.value.trim()
                if (value !== (state.description ?? '')) {
                  onUpdate(state.id, { description: value || null })
                }
              }}
              placeholder="Qué ocurre en esta fase (opcional)"
              rows={3}
              className="textarea mb-2.5"
              aria-label="Descripción interna de la fase"
            />
            <ColorPicker
              value={state.color}
              onChange={(color) => {
                setColorRejection(null)
                onUpdate(state.id, { color })
              }}
              colors={PHASE_PRESET_COLORS}
              legibilityCheck={colorCheck}
              onRejected={(hex) => {
                const issue = checkPhaseColor(hex, neighborColors)
                setColorRejection({
                  stateId: state.id,
                  message: issue?.message ?? '',
                })
              }}
              size="sm"
              showTitles={false}
            />
            <details className="group mt-2.5">
              <summary className="flex cursor-pointer list-none items-center gap-1 text-[11.5px] font-medium text-(--color-ink-soft) select-none">
                <ChevronDown
                  size={12}
                  className="transition-transform group-open:rotate-180"
                />
                Avanzado: identificador de icono
              </summary>
              <div className="mt-2 pl-4">
                <input
                  key={`${state.id}-icon-${state.updated_at}`}
                  defaultValue={state.icon ?? ''}
                  onBlur={(e) => {
                    const value = e.target.value.trim()
                    if (value !== (state.icon ?? '')) {
                      onUpdate(state.id, { icon: value || null })
                    }
                  }}
                  placeholder="Ej. ship, truck, anchor"
                  className="input"
                  aria-label="Identificador de icono de la fase"
                />
                <p className="m-0 mt-1.5 text-[11px] leading-relaxed text-(--color-ink-faint)">
                  Es un identificador técnico reservado para vistas que usen
                  iconos; si queda vacío, la fase sigue funcionando igual.
                </p>
              </div>
            </details>
          </>
        ) : (
          <div>
            <p className="m-0 text-[13.5px] text-(--color-ink)">{state.name}</p>
            <p className="m-0 mt-1 text-[12px] leading-relaxed text-(--color-ink-faint)">
              {state.description ?? 'Sin descripción interna.'}
            </p>
          </div>
        )}
        <p className="m-0 mt-2 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
          El color es sólo para reconocer la fase de un vistazo. Nunca es el
          único indicador: siempre va con el nombre al lado.
        </p>
        {(colorWarning ?? currentColorIssue?.message) && (
          <p className="m-0 mt-2 text-[11.5px] leading-relaxed text-(--color-rust-ink)">
            {colorWarning ?? currentColorIssue?.message}
          </p>
        )}
      </section>

      <section className="border-t border-(--color-line) px-4 py-3.5">
        <h3 className="m-0 mb-2.5 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
          Dónde va en la cadena
        </h3>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[13px] text-(--color-ink)">
            #{state.sort_order}
          </span>
          <span className="text-[12.5px] text-(--color-ink-soft)">
            número de orden — se arrastra desde la vista Lista
          </span>
        </div>
        {vm.duplicateOrder && (
          <p className="m-0 mt-2 text-[11.5px] leading-relaxed text-(--color-rust-ink)">
            Otra fase tiene este mismo número. Mientras estén empatadas, el
            orden entre las dos lo decide el nombre — arrastrarlas entre sí no
            alcanza para desempatarlas, hace falta el número manual de
            «Avanzado», abajo.
          </p>
        )}
        {canWrite && (
          <details className="group mt-2.5">
            <summary className="flex cursor-pointer list-none items-center gap-1 text-[11.5px] font-medium text-(--color-ink-soft) select-none">
              <ChevronDown
                size={12}
                className="transition-transform group-open:rotate-180"
              />
              Avanzado: número de orden a mano
            </summary>
            <div className="mt-2 pl-4">
              <p className="m-0 mb-2 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
                Arrastrar en la vista Lista permuta los números que las fases ya
                tienen, no los renumera: si dos ya comparten uno, arrastrarlas
                entre sí les devuelve el mismo par y no las desempata. Este
                campo es la única salida para ese caso — cambiá el número de una
                para que quede sin empate.
              </p>
              <div className="flex items-center gap-2">
                <input
                  key={`${state.id}-order-${state.updated_at}`}
                  type="number"
                  defaultValue={state.sort_order}
                  onBlur={(e) => {
                    const value = Number(e.target.value)
                    if (Number.isFinite(value) && value !== state.sort_order) {
                      onUpdate(state.id, { sort_order: value })
                    }
                  }}
                  className="input w-[86px] text-center font-mono"
                  aria-label="Número de orden"
                />
                <span className="text-[12.5px] text-(--color-ink-soft)">
                  nuevo número
                </span>
              </div>
            </div>
          </details>
        )}
        <div className="mt-3 grid gap-2 rounded-xl border border-(--color-line) bg-(--color-paper-soft) p-3">
          {canWrite ? (
            <>
              <label className="flex items-start gap-2 text-[12.5px] text-(--color-ink)">
                <input
                  type="checkbox"
                  checked={state.is_initial}
                  disabled={busy}
                  onChange={(e) =>
                    onUpdate(state.id, { is_initial: e.target.checked })
                  }
                />
                <span>
                  <strong>Estado inicial</strong>
                  <span className="mt-0.5 block text-[11px] leading-relaxed font-normal text-(--color-ink-faint)">
                    Se ofrece cuando {f.un} {caps.noun.one} todavía no tiene
                    estado.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 text-[12.5px] text-(--color-ink)">
                <input
                  type="checkbox"
                  checked={state.is_final}
                  disabled={busy}
                  onChange={(e) =>
                    onUpdate(state.id, { is_final: e.target.checked })
                  }
                />
                <span>
                  <strong>Estado final</strong>
                  <span className="mt-0.5 block text-[11px] leading-relaxed font-normal text-(--color-ink-faint)">
                    Sale de la cadena activa y se muestra como una salida.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 text-[12.5px] text-(--color-ink)">
                <input
                  type="checkbox"
                  checked={state.is_active}
                  disabled={busy}
                  onChange={(e) => onSetActive(vm, e.target.checked)}
                />
                <span>
                  <strong>Fase activa</strong>
                  <span className="mt-0.5 block text-[11px] leading-relaxed font-normal text-(--color-ink-faint)">
                    Una fase jubilada conserva su historial, pero no puede ser
                    un destino nuevo.
                  </span>
                </span>
              </label>
            </>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {state.is_initial && <span className="badge">Inicial</span>}
              {state.is_final && <span className="badge">Final</span>}
              <span className="badge">
                {state.is_active ? 'Activa' : 'Jubilada'}
              </span>
            </div>
          )}
        </div>
      </section>

      <OutOfRuleSection
        kind={kind}
        outOfRule={outOfRule}
        visibility={outOfRuleVisibility}
        present={vm.vehicles}
      />

      <StateRequirementsSection
        vm={vm}
        kind={kind}
        catalogHref={documentCatalogHref}
        documentTypes={documentTypes}
        canWrite={canWrite}
        busy={busy}
        onAdd={(input) => onAddRequirement(state.id, input)}
        onSetBlocking={onSetRequirementBlocking}
        onEditShape={onSetRequirementShape}
        {...(onSetRequirementThreshold
          ? { onSetThreshold: onSetRequirementThreshold }
          : {})}
        onRemove={onRemoveRequirement}
        onRenameDocumentType={onRenameDocumentType}
        waitOffer={waitOffer}
        {...(onPreviewImpact
          ? {
              onPreviewImpact: (candidate: RequirementCandidate) =>
                onPreviewImpact(state.id, candidate),
            }
          : {})}
        {...(onAddWait
          ? {
              onAddWait: (waitStateId: string) =>
                onAddWait(state.id, waitStateId),
            }
          : {})}
      />

      {vm.awaitedBy.length > 0 && (
        <section className="border-t border-(--color-line) px-4 py-3.5">
          <h3 className="m-0 mb-2.5 flex items-center gap-1.5 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
            <Hourglass size={11} /> La esperan otras fases
          </h3>
          <p className="m-0 mb-2 text-[11.5px] leading-relaxed text-(--color-ink-soft)">
            {vm.awaitedBy.length === 1
              ? 'La espera 1 fase de otro flujo'
              : `La esperan ${vm.awaitedBy.length} fases de otros flujos`}
            . Mientras haya esperas que la nombran no se puede borrar:{' '}
            {state.is_active
              ? 'quitá esas esperas en la pestaña de ese flujo, o jubilá esta fase.'
              : 'quitá esas esperas en la pestaña de ese flujo.'}
          </p>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {vm.awaitedBy.map((w) => (
              <li
                key={w.requirementId}
                className="flex flex-wrap items-center gap-1.5 text-[12px] text-(--color-ink)"
              >
                {w.isBlocking ? (
                  <Lock
                    size={11}
                    className="flex-none text-(--color-rust-ink)"
                  />
                ) : null}
                {viewableFlows.includes(w.stateFlow) ? (
                  <Link
                    href={flowPhaseHref(w.stateFlow, w.stateId)}
                    className="underline"
                  >
                    «{w.stateName}» de {FLOW_LABEL[w.stateFlow]}
                  </Link>
                ) : (
                  <span>
                    «{w.stateName}» de {FLOW_LABEL[w.stateFlow]}
                  </span>
                )}
                <span className="text-(--color-ink-faint)">
                  {w.isBlocking ? 'bloquea' : 'solo avisa'}
                </span>
              </li>
            ))}
          </ul>
          {!state.is_active && (
            <p className="m-0 mt-2 text-[11.5px] leading-relaxed text-(--color-rust-ink)">
              Esta fase está jubilada: nadie nuevo llega a ella, así que esas
              esperas sólo las cumplen los que ya pasaron.
            </p>
          )}
        </section>
      )}

      <section className="border-t border-(--color-line) px-4 py-3.5">
        <h3 className="m-0 mb-2.5 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
          De dónde llega y hacia dónde va
        </h3>

        <p className="m-0 mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.07em] text-(--color-pine-ink) uppercase">
          <ArrowDownLeft size={11} /> Llega desde ({vm.incoming.length})
        </p>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {vm.incoming.map((i) => (
            <span
              key={i.transitionId}
              className="inline-flex items-center gap-1.5 rounded-full border border-(--color-line) bg-(--color-paper-soft) px-2.5 py-1 text-[12px] text-(--color-ink-soft)"
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ background: i.state.color }}
              />
              {i.state.name}
            </span>
          ))}
          {vm.incoming.length === 0 && (
            <span className="text-[11.5px] text-(--color-ink-faint)">
              {state.is_initial
                ? 'es el punto de entrada'
                : 'no se llega desde ninguna fase: es inalcanzable'}
            </span>
          )}
        </div>

        <p className="m-0 mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.07em] text-(--color-copper-ink) uppercase">
          <ArrowUpRight size={11} /> Va hacia ({vm.outgoing.length})
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          {vm.outgoing.map((o) => (
            <span
              key={o.transitionId}
              className="inline-flex items-center gap-1.5 rounded-full border border-(--color-line) bg-(--color-surface) px-2.5 py-1 text-[12px] text-(--color-ink-soft)"
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ background: o.state.color }}
              />
              {o.state.name}
              {canWrite && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onRemoveTransition(o.transitionId)}
                  aria-label={`Quitar salto a ${o.state.name}`}
                >
                  <X size={10} />
                </button>
              )}
            </span>
          ))}

          {canWrite &&
            (addingTarget === '' ? (
              <button
                type="button"
                onClick={() => setAddingTarget(candidates[0]?.state.id ?? '')}
                disabled={candidates.length === 0}
                className="inline-flex items-center gap-1 rounded-full border border-dashed border-(--color-line-strong) px-2.5 py-1 text-[12px] text-(--color-ink-soft) disabled:opacity-50"
              >
                <Plus size={11} /> Añadir salida
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5">
                <select
                  value={addingTarget}
                  onChange={(e) => setAddingTarget(e.target.value)}
                  className="select w-auto text-xs"
                  aria-label="Fase destino"
                >
                  {candidates.map((c) => (
                    <option key={c.state.id} value={c.state.id}>
                      {c.state.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    onAddTransition(state.id, addingTarget)
                    setAddingTarget('')
                  }}
                  className="btn btn-ghost btn-sm"
                >
                  OK
                </button>
              </span>
            ))}
        </div>

        {vm.outgoing.length === 0 && !state.is_final && (
          <p className="m-0 mt-2 text-[11.5px] leading-relaxed text-(--color-rust-ink)">
            Sin salida: {f.un} {caps.noun.one} que entre acá no puede seguir
            avanzando{kind === 'usa' ? ', ni con permiso de dueño' : ''} — el
            grafo no ofrece a dónde ir.
            {vm.vehicles > 0 && (
              <>
                {' '}
                Hay <strong>{vm.vehicles}</strong> adentro ahora mismo.
              </>
            )}
          </p>
        )}
      </section>

      {rules.logistics && (
        <section className="border-t border-(--color-line) px-4 py-3.5">
          <h3 className="m-0 mb-2.5 flex items-center gap-1.5 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
            <GitBranch size={11} /> Participación en logística
          </h3>
          {canWrite ? (
            <label className="flex items-start gap-2 text-[13px] text-(--color-ink)">
              <input
                type="checkbox"
                checked={state.is_logistics_phase}
                disabled={busy}
                onChange={(e) => onSetLogisticsPhase(vm, e.target.checked)}
              />
              <span>
                <strong>Es fase de logística</strong>
                <span className="mt-0.5 block text-[11.5px] leading-relaxed font-normal text-(--color-ink-faint)">
                  Aparece en La cadena, Medición y los filtros cuando además
                  está activa y no es final.
                </span>
              </span>
            </label>
          ) : (
            <span
              className={cn(
                'badge !text-[10.5px]',
                state.is_logistics_phase ? 'badge-copper' : '',
              )}
            >
              {state.is_logistics_phase
                ? 'Es fase de logística'
                : 'No es fase de logística'}
            </span>
          )}
          {!state.is_logistics_phase && vm.vehicles > 0 && (
            <p className="m-0 mt-2 text-[11.5px] leading-relaxed text-(--color-rust-ink)">
              Hay {vm.vehicles} vehículo{vm.vehicles === 1 ? '' : 's'} acá, pero
              esta fase no participa en las pantallas de logística.
            </p>
          )}
        </section>
      )}

      {rules.stale_alert && (
        <section className="border-t border-(--color-line) px-4 py-3.5">
          <h3 className="m-0 mb-2.5 flex items-center gap-1.5 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
            <BellRing size={11} /> Alerta por demora
          </h3>
          <div className="flex items-center gap-2.5">
            {canWrite ? (
              <input
                key={`${state.id}-stale-${state.updated_at}`}
                type="number"
                min={0}
                defaultValue={state.stale_after_days ?? ''}
                placeholder={String(staleDefaultDays)}
                onBlur={(e) => {
                  const raw = e.target.value.trim()
                  const value = raw === '' ? null : Number(raw)
                  if (
                    (value === null ||
                      (Number.isInteger(value) && value >= 0)) &&
                    value !== state.stale_after_days
                  ) {
                    onUpdate(state.id, { stale_after_days: value })
                  }
                }}
                className="input w-[88px] text-center font-mono"
                aria-label="Días antes de alertar por demora"
              />
            ) : (
              <span className="rounded-lg border border-(--color-line) bg-(--color-surface) px-3 py-1.5 font-mono text-[13px] text-(--color-ink)">
                {vm.staleDays}
              </span>
            )}
            <span className="text-[12.5px] text-(--color-ink-soft)">
              días en la fase
            </span>
            <span className="flex-1" />
            {vm.staleInherited && (
              <span className="flex-none rounded-lg bg-(--color-surface-3) px-2 py-1 text-[11px] font-semibold text-(--color-ink-soft)">
                heredado
              </span>
            )}
          </div>
          <p className="m-0 mt-2 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
            Dejá el campo vacío para heredar {staleDefaultDays} días; escribí 0
            para no generar alertas en esta fase.{' '}
            {vm.avgDays != null
              ? `El promedio real acá es ${vm.avgDays} días.`
              : 'Todavía no hay estadías cerradas para calcular el promedio real.'}
          </p>
          {kind === 'china' ? (
            <p className="m-0 mt-2 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
              Este umbral sólo tiene efecto con la fase activa y no final, y el
              aviso le llega a quien puede mover la unidad desde acá: quien
              tiene «Mover unidades China de fase» y un rol de alguna fase a la
              que puede pasar.
            </p>
          ) : (
            !state.is_logistics_phase && (
              <p className="m-0 mt-2 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
                Este umbral sólo tiene efecto cuando «Es fase de logística» está
                marcado y la fase está activa y no es final.
              </p>
            )
          )}
        </section>
      )}

      <section className="border-t border-(--color-line) px-4 py-3.5">
        <h3 className="m-0 mb-2.5 flex items-center gap-1.5 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
          <Container size={11} /> Contenedor
        </h3>
        <p className="m-0 mb-2.5 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
          Fuera de las fases con esto encendido, el contenedor no se pone, no se
          cambia ni se vacía; lo que {f.un} {caps.noun.one} ya tiene se
          conserva. Los demás datos de transporte —naviera, puertos y fechas—
          siguen editándose.
        </p>
        {canWrite && onSetContainerWindow ? (
          <label className="flex items-start gap-2 text-[13px] text-(--color-ink)">
            <input
              type="checkbox"
              checked={state.allows_container_assignment}
              disabled={busy}
              onChange={(e) =>
                onSetContainerWindow(
                  state.id,
                  e.target.checked,
                  state.updated_at,
                )
              }
            />
            <span>
              <strong>{caps.containerAssignment.label}</strong>
              <span className="mt-0.5 block text-[11.5px] leading-relaxed font-normal text-(--color-ink-faint)">
                En esta fase se puede poner, cambiar o vaciar{' '}
                {caps.containerAssignment.covers}.
              </span>
            </span>
          </label>
        ) : (
          <span
            className={cn(
              'badge !text-[10.5px]',
              state.allows_container_assignment ? '' : 'badge-copper',
            )}
          >
            {state.allows_container_assignment
              ? 'Se puede asignar contenedor'
              : 'No se asigna contenedor'}
          </span>
        )}
        {!state.allows_container_assignment && vm.vehicles > 0 && (
          <p className="m-0 mt-2 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
            Hay {countNoun(kind, vm.vehicles)} acá ahora: lo que ya{' '}
            {vm.vehicles === 1 ? 'tiene' : 'tienen'} se conserva, pero mientras{' '}
            {vm.vehicles === 1 ? 'siga' : 'sigan'} en esta fase no se{' '}
            {vm.vehicles === 1 ? 'le' : 'les'} puede poner, cambiar ni vaciar el
            contenedor.
          </p>
        )}
      </section>

      {caps.customsDeclaration && (
        <section className="border-t border-(--color-line) px-4 py-3.5">
          <h3 className="m-0 mb-2.5 flex items-center gap-1.5 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
            <FileStack size={11} /> Declaración de aduana
          </h3>
          <p className="m-0 mb-2.5 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
            Fuera de las fases con esto encendido, un vehículo no se mete ni se
            saca de una declaración, ni se borra la declaración que lo ampara;
            lo que ya tiene se conserva. El número, el aforo y los tributos de
            la declaración siguen editándose.
          </p>
          {canWrite && onSetCustomsWindow ? (
            <label className="flex items-start gap-2 text-[13px] text-(--color-ink)">
              <input
                type="checkbox"
                checked={state.allows_customs_declaration}
                disabled={busy}
                onChange={(e) =>
                  onSetCustomsWindow(
                    state.id,
                    e.target.checked,
                    state.updated_at,
                  )
                }
              />
              <span>
                <strong>Se puede meter o sacar de una declaración</strong>
                <span className="mt-0.5 block text-[11.5px] leading-relaxed font-normal text-(--color-ink-faint)">
                  En esta fase se arma la declaración: el buscador de la
                  declaración ofrece sus vehículos, y se pueden quitar.
                </span>
              </span>
            </label>
          ) : (
            <span
              className={cn(
                'badge !text-[10.5px]',
                state.allows_customs_declaration ? '' : 'badge-copper',
              )}
            >
              {state.allows_customs_declaration
                ? 'Se puede meter o sacar de una declaración'
                : 'No se arma la declaración'}
            </span>
          )}
          {!state.allows_customs_declaration && vm.vehicles > 0 && (
            <p className="m-0 mt-2 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
              Hay {countNoun(kind, vm.vehicles)} acá ahora: la declaración que
              ya {vm.vehicles === 1 ? 'tiene' : 'tienen'} se conserva, pero
              mientras {vm.vehicles === 1 ? 'siga' : 'sigan'} en esta fase no se{' '}
              {vm.vehicles === 1 ? 'lo' : 'los'} puede meter ni sacar de una.
            </p>
          )}
        </section>
      )}

      {caps.roleRule === 'vehicle' ? (
        <RoleRuleSection
          key={state.id}
          vm={vm}
          grants={roleGrants}
          canWrite={canWrite}
          busy={busy}
          onSavePhase={(draft) => onSavePhaseRule(vm, draft)}
          onSaveTransition={(incoming, draft) =>
            onSaveTransitionRule(vm, incoming, draft)
          }
          onRevertTransition={(incoming) =>
            onRevertTransitionRule(vm, incoming)
          }
        />
      ) : (
        <PartRoleRuleSection
          key={state.id}
          flow={kind === 'china' ? 'china' : 'parts'}
          vm={vm}
          grants={roleGrants}
          canWrite={canWrite}
          busy={busy}
          onSave={(draft) => onSavePhaseRule(vm, draft)}
        />
      )}

      {rules.public_showcase && (
        <section className="border-t border-(--color-line) px-4 py-3.5">
          <h3 className="m-0 mb-2.5 flex items-center gap-1.5 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
            <Globe size={11} /> Vitrina del sitio público
          </h3>
          <p className="m-0 mb-2.5 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
            Los vehículos que estén en esta fase <strong>pueden</strong> salir
            en elimportadordevehiculos.com, donde los ve cualquiera sin iniciar
            sesión. «Pueden» y no «salen»: hacen falta las dos cosas, la fase
            marcada acá y cada vehículo publicado desde su ficha. No confundir
            con el portal del cliente de abajo, que es para una persona que ya
            compró.
          </p>
          {canWrite ? (
            <label className="flex items-center gap-2 text-[13px] text-(--color-ink)">
              <input
                type="checkbox"
                checked={state.is_public_listing}
                disabled={busy}
                onChange={(e) =>
                  onUpdate(state.id, {
                    is_public_listing: e.target.checked,
                  })
                }
              />
              Fase vitrina
            </label>
          ) : (
            <p className="m-0 text-[13px] text-(--color-ink)">
              {state.is_public_listing
                ? 'Es fase vitrina'
                : 'No es fase vitrina'}
            </p>
          )}
          {state.is_public_listing && !showUsa && (
            <p className="m-0 mt-2 text-[11.5px] leading-relaxed text-(--color-rust-ink)">
              El catálogo USA del sitio está apagado en Configuración → Sitio
              web, así que hoy esto no muestra nada, por más vehículos
              publicados que haya acá.
            </p>
          )}
          {state.is_public_listing && !state.is_active && (
            <p className="m-0 mt-2 text-[11.5px] leading-relaxed text-(--color-rust-ink)">
              Esta fase está jubilada, y la vista pública sólo cruza contra
              fases activas: marcarla como vitrina no la hace aparecer.
            </p>
          )}
          {state.is_public_listing && vm.vehicles > 0 && (
            <p className="m-0 mt-2 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
              Hay <strong>{vm.vehicles}</strong>{' '}
              {vm.vehicles === 1 ? 'vehículo' : 'vehículos'} acá ahora: los que
              estén publicados se ven en el sitio.
            </p>
          )}
        </section>
      )}

      {rules.client_portal && (
        <section className="border-t border-(--color-line) px-4 py-3.5">
          <h3 className="m-0 mb-2.5 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
            Portal del cliente
          </h3>
          <p className="m-0 mb-2.5 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
            Esto reemplaza la jerga interna: el cliente ve el nombre de abajo,
            nunca el nombre de esta fase. Sin ese nombre cargado, la fase no
            aparece en el portal aunque esta casilla esté prendida.
          </p>
          {canWrite ? (
            <>
              <label className="mb-2.5 flex items-center gap-2 text-[13px] text-(--color-ink)">
                <input
                  type="checkbox"
                  checked={state.is_client_visible}
                  disabled={busy}
                  onChange={(e) =>
                    onUpdate(state.id, {
                      is_client_visible: e.target.checked,
                    })
                  }
                />
                Visible para el cliente
              </label>
              <input
                key={`${state.id}-client_label-${state.updated_at}`}
                defaultValue={state.client_label ?? ''}
                onBlur={(e) => {
                  const value = e.target.value.trim()
                  if (value !== (state.client_label ?? '')) {
                    onUpdate(state.id, {
                      client_label: value || null,
                    })
                  }
                }}
                placeholder="Nombre para el cliente (ej. «En camino al puerto»)"
                className="input mb-2.5"
                aria-label="Nombre de la fase para el cliente"
              />
              <textarea
                key={`${state.id}-client_description-${state.updated_at}`}
                defaultValue={state.client_description ?? ''}
                onBlur={(e) => {
                  const value = e.target.value.trim()
                  if (value !== (state.client_description ?? '')) {
                    onUpdate(state.id, {
                      client_description: value || null,
                    })
                  }
                }}
                placeholder="Descripción para el cliente (opcional)"
                rows={2}
                className="textarea"
                aria-label="Descripción de la fase para el cliente"
              />
            </>
          ) : (
            <p className="m-0 text-[13px] text-(--color-ink)">
              {state.is_client_visible
                ? `Visible para el cliente como «${state.client_label ?? 'sin nombre cargado'}»`
                : 'No visible para el cliente'}
            </p>
          )}
        </section>
      )}

      <section className="border-t border-(--color-line) px-4 py-3.5">
        <h3 className="m-0 mb-2.5 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
          Eliminar fase
        </h3>
        <div className="rounded-xl border border-(--color-line) bg-(--color-paper-soft) px-3 py-2.5">
          {deleteBlockers.length > 0 ? (
            <>
              <p className="m-0 mb-1.5 flex items-center gap-1.5 text-[11.5px] font-medium text-(--color-ink)">
                <Lock
                  size={13}
                  className="flex-none text-(--color-ink-faint)"
                />
                No se puede borrar
              </p>
              <ul className="m-0 mb-2.5 list-disc pl-5 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
                {deleteBlockers.map((b) => (
                  <li key={b.key}>{b.label}</li>
                ))}
              </ul>
            </>
          ) : (
            <p className="m-0 mb-2.5 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
              {kind === 'usa'
                ? 'No tiene vehículos, historial ni autoclasificación de subasta asociados: se puede borrar de verdad.'
                : `No tiene ${caps.noun.many} ni historial asociados: se puede borrar de verdad.`}
              {kind !== 'usa' && cascade.label != null && (
                <>
                  {' '}
                  Al borrarla se van también{' '}
                  <strong className="text-(--color-ink)">
                    {cascade.label}
                  </strong>
                  .
                </>
              )}
            </p>
          )}
          {canWrite && (deleteBlockers.length === 0 || state.is_active) && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onDeleteState(vm)}
              className="btn btn-ghost btn-sm text-(--color-rust-ink)"
            >
              <Trash2 size={13} />
              {deleteBlockers.length > 0
                ? 'Jubilar en su lugar'
                : 'Borrar fase'}
            </button>
          )}
        </div>
      </section>
    </div>
  )
}
