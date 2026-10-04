'use client'

import { GripVertical, Info } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  FLOW_STRUCTURE,
  nounForms,
  formatRequirements,
  type FlowGroup,
  type FlowKind,
  type FlowStateVM,
} from '@/features/configuracion/lib/flow-model'
import {
  resolveFlowRules,
  type FlowRules,
} from '@/features/configuracion/lib/flow-rules'
import {
  useFlowDragGroup,
  type FlowDragHandleProps,
} from './use-flow-drag-group'

/** La columna «Umbral» es de vehículos (`staleAlert`): repuestos no la tiene. */
const COLS =
  'grid grid-cols-[54px_minmax(0,1.5fr)_92px_minmax(0,1.35fr)_96px_96px_108px] gap-3.5'
const COLS_NO_THRESHOLD =
  'grid grid-cols-[54px_minmax(0,1.5fr)_92px_minmax(0,1.35fr)_96px_96px] gap-3.5'

/**
 * Vista «Lista»: las 7 columnas del prototipo, partidas en tres tablas — una
 * por grupo de `buildFlowModel()` — para que el orden se entienda de un
 * vistazo (mismo criterio de agrupar-y-explicar que «El camino», ver
 * `flow-chain.tsx`) y para que arrastrar quede acotado al grupo, tal como
 * exige `reorder_vehicle_states`: nunca se arma una lista que mezcle cadena,
 * salidas y jubilados.
 */
export function FlowList({
  kind = 'usa',
  rules = resolveFlowRules(kind),
  chain,
  exits,
  retired,
  canWrite,
  reordering,
  selectedId,
  onSelect,
  onReorderPreview,
  onReorderCommit,
}: {
  kind?: FlowKind
  rules?: FlowRules
  chain: FlowStateVM[]
  exits: FlowStateVM[]
  retired: FlowStateVM[]
  canWrite: boolean
  /** Hay una escritura en curso (de cualquier tipo): frena un segundo arrastre hasta que la primera responda. */
  reordering: boolean
  selectedId: string | null
  onSelect: (id: string) => void
  onReorderPreview: (group: FlowGroup, ids: string[]) => void
  onReorderCommit: (group: FlowGroup, ids: string[]) => void
}) {
  const sinSalida = chain.filter((v) => v.outgoing.length === 0).length
  const caps = FLOW_STRUCTURE[kind]
  const f = nounForms(kind)

  return (
    <div className="space-y-5">
      <FlowListGroup
        kind={kind}
        rules={rules}
        group="chain"
        title="En la cadena"
        description={`El orden en que ${f.un} ${caps.noun.one} pasa de una fase a la siguiente.`}
        items={chain}
        canWrite={canWrite}
        reordering={reordering}
        selectedId={selectedId}
        onSelect={onSelect}
        onReorderPreview={onReorderPreview}
        onReorderCommit={onReorderCommit}
      />

      {exits.length > 0 && (
        <FlowListGroup
          kind={kind}
          rules={rules}
          group="exits"
          title="Salidas del camino"
          description={`Estados finales: ${f.el} ${caps.noun.one} se va de la cadena y no vuelve.`}
          items={exits}
          canWrite={canWrite}
          reordering={reordering}
          selectedId={selectedId}
          onSelect={onSelect}
          onReorderPreview={onReorderPreview}
          onReorderCommit={onReorderCommit}
        />
      )}

      {retired.length > 0 && (
        <FlowListGroup
          kind={kind}
          rules={rules}
          group="retired"
          title="Jubiladas"
          description={`Fuera de las opciones futuras, pero siguen siendo el estado actual de ${caps.noun.many} ${f.viejos}.`}
          items={retired}
          canWrite={canWrite}
          reordering={reordering}
          selectedId={selectedId}
          onSelect={onSelect}
          onReorderPreview={onReorderPreview}
          onReorderCommit={onReorderCommit}
        />
      )}

      <div className="flex items-center gap-2.5 rounded-2xl border border-(--color-line) bg-(--color-paper-soft) px-5 py-3">
        <Info size={14} className="flex-none text-(--color-ink-faint)" />
        <span className="text-[12.5px] text-(--color-ink-faint)">
          {sinSalida > 0
            ? `«Va hacia 0» significa sin salida: ${f.el} ${caps.noun.one} entra y no puede seguir. ${
                sinSalida === 1 ? 'Una fase está' : `${sinSalida} fases están`
              } así hoy.`
            : 'Ninguna fase quedó sin salida: de todas se puede seguir avanzando. «Llega desde 0» en la primera fila es correcto — es el estado inicial.'}
        </span>
      </div>
    </div>
  )
}

function FlowListGroup({
  kind,
  rules,
  group,
  title,
  description,
  items,
  canWrite,
  reordering,
  selectedId,
  onSelect,
  onReorderPreview,
  onReorderCommit,
}: {
  kind: FlowKind
  rules: FlowRules
  group: FlowGroup
  title: string
  description: string
  items: FlowStateVM[]
  canWrite: boolean
  reordering: boolean
  selectedId: string | null
  onSelect: (id: string) => void
  onReorderPreview: (group: FlowGroup, ids: string[]) => void
  onReorderCommit: (group: FlowGroup, ids: string[]) => void
}) {
  const drag = useFlowDragGroup({
    items: items.map((v) => ({ id: v.state.id, name: v.state.name })),
    disabled: !canWrite || reordering,
    onPreview: (ids) => onReorderPreview(group, ids),
    onCommit: (ids) => onReorderCommit(group, ids),
  })
  const instructionsId = `flow-reorder-instructions-${group}`
  const caps = FLOW_STRUCTURE[kind]
  const cols = rules.stale_alert ? COLS : COLS_NO_THRESHOLD

  return (
    <section className="overflow-hidden rounded-2xl border border-(--color-line) bg-(--color-surface)">
      <header className="border-b border-(--color-line) bg-(--color-paper-soft) px-5 py-2.5">
        <div className="flex flex-wrap items-baseline gap-2">
          <h3 className="m-0 text-[12.5px] font-semibold text-(--color-ink)">
            {title}
          </h3>
          <span className="font-mono text-[11px] text-(--color-ink-faint)">
            {items.length}
          </span>
        </div>
        <p className="m-0 mt-0.5 text-[11.5px] leading-snug text-(--color-ink-faint)">
          {description}
        </p>
      </header>

      {canWrite && (
        <p id={instructionsId} className="sr-only">
          Fila reordenable. Con el mouse o el dedo, arrastrá desde el ícono de
          agarre. Con teclado: flecha arriba o abajo para mover un lugar, Inicio
          o Fin para ir a los extremos.
        </p>
      )}
      <div aria-live="polite" className="sr-only">
        {drag.announcement}
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[900px]">
          <div
            className={cn(
              'flex items-center border-b border-(--color-line) py-2.5 text-[10.5px] font-semibold tracking-[0.08em] text-(--color-ink-faint) uppercase',
            )}
          >
            {canWrite && <span className="w-9 flex-none" aria-hidden />}
            <div className={cn(cols, 'flex-1 px-5')}>
              <div>Orden</div>
              <div>Fase</div>
              <div>
                {caps.noun.many.charAt(0).toUpperCase() +
                  caps.noun.many.slice(1)}
              </div>
              <div>Qué pide para entrar</div>
              <div>Llega desde</div>
              <div>Va hacia</div>
              {rules.stale_alert && <div className="text-right">Umbral</div>}
            </div>
          </div>

          {items.map((vm, index) => (
            <FlowListRow
              key={vm.state.id}
              cols={cols}
              showThreshold={rules.stale_alert}
              vm={vm}
              selected={vm.state.id === selectedId}
              canWrite={canWrite}
              dragging={drag.isDragging(index)}
              rowRef={drag.getRowRef(index)}
              handleProps={drag.getHandleProps(index)}
              instructionsId={instructionsId}
              onSelect={() => onSelect(vm.state.id)}
            />
          ))}
        </div>
      </div>
    </section>
  )
}

function FlowListRow({
  cols,
  showThreshold,
  vm,
  selected,
  canWrite,
  dragging,
  rowRef,
  handleProps,
  instructionsId,
  onSelect,
}: {
  cols: string
  showThreshold: boolean
  vm: FlowStateVM
  selected: boolean
  canWrite: boolean
  dragging: boolean
  rowRef: (el: HTMLElement | null) => void
  handleProps: FlowDragHandleProps
  instructionsId: string
  onSelect: () => void
}) {
  const { state } = vm
  const unreachable = vm.incoming.length === 0 && !state.is_initial
  const dead = vm.outgoing.length === 0 && !state.is_final

  return (
    <div
      ref={rowRef}
      className={cn(
        'flex items-stretch border-b border-(--color-line) last:border-b-0',
        dragging && 'opacity-50',
      )}
    >
      {canWrite && (
        <button
          type="button"
          {...handleProps}
          aria-describedby={instructionsId}
          aria-roledescription="fase reordenable"
          className="flex w-9 flex-none touch-none items-center justify-center text-(--color-ink-faint) hover:text-(--color-ink-soft) disabled:opacity-30 disabled:hover:text-(--color-ink-faint)"
        >
          <GripVertical size={14} />
        </button>
      )}

      <button
        type="button"
        onClick={onSelect}
        className={cn(
          cols,
          'min-w-0 flex-1 items-center px-5 py-3 text-left',
          selected
            ? 'bg-(--color-copper-soft)'
            : 'hover:bg-(--color-paper-soft)',
        )}
      >
        <div className="flex items-center gap-1 font-mono text-[12px] text-(--color-ink-faint)">
          #{state.sort_order}
          {vm.duplicateOrder && (
            <span className="text-(--color-rust-ink)" title="Orden duplicado">
              !
            </span>
          )}
        </div>

        <div className="flex min-w-0 items-center gap-2">
          <span
            className="h-2 w-2 flex-none rounded-full"
            style={{ background: state.color }}
          />
          <span
            className={cn(
              'min-w-0 flex-1 truncate text-[13px] font-medium text-(--color-ink)',
              !state.is_active && 'opacity-60',
            )}
          >
            {state.name}
          </span>
          {state.is_initial && (
            <span className="badge badge-pine flex-none !px-1.5 !text-[9.5px]">
              inicio
            </span>
          )}
          {state.is_final && (
            <span className="flex-none rounded-lg bg-(--color-surface-3) px-1.5 py-px text-[9.5px] font-semibold text-(--color-ink-soft)">
              fin
            </span>
          )}
          {!state.is_active && (
            <span className="flex-none rounded-lg bg-(--color-surface-3) px-1.5 py-px text-[9.5px] font-semibold text-(--color-ink-soft)">
              jubilada
            </span>
          )}
        </div>

        <div
          className={cn(
            'font-mono text-[12.5px] font-medium',
            vm.vehicles >= 20
              ? 'font-semibold text-(--color-rust-ink)'
              : vm.vehicles === 0
                ? 'text-(--color-ink-faint)'
                : 'text-(--color-ink)',
          )}
        >
          {vm.vehicles}
        </div>

        <div
          className={cn(
            'min-w-0 text-[12px] leading-snug',
            vm.blockingCount > 0
              ? 'text-(--color-ink)'
              : 'text-(--color-ink-faint)',
          )}
        >
          {formatRequirements(vm.requirements)}
        </div>

        <div
          className={cn(
            'font-mono text-[12px]',
            unreachable ? 'text-(--color-rust-ink)' : 'text-(--color-ink-soft)',
          )}
        >
          {vm.incoming.length}
        </div>

        <div
          className={cn(
            'font-mono text-[12px]',
            dead ? 'text-(--color-rust-ink)' : 'text-(--color-ink-soft)',
          )}
        >
          {vm.outgoing.length}
        </div>

        {showThreshold && (
          <div className="text-right text-[12px] text-(--color-ink-faint)">
            {vm.staleDays} d{vm.staleInherited ? ' · heredado' : ''}
          </div>
        )}
      </button>
    </div>
  )
}
