'use client'

import { Info } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  formatRequirements,
  type FlowModel,
  type FlowStateVM,
} from '@/features/configuracion/lib/flow-model'

const COLS =
  'grid grid-cols-[54px_minmax(0,1.5fr)_92px_minmax(0,1.35fr)_96px_96px_108px] gap-3.5'

/**
 * Vista «Lista»: las 7 columnas del prototipo.
 *
 * Los dos ceros de las columnas de transiciones se pintan distinto a propósito:
 * `Va hacia 0` es siempre un problema —el vehículo entra y no puede seguir—,
 * pero `Llega desde 0` es **correcto** en el estado inicial y sólo es alarma en
 * los demás, donde significa que la fase es inalcanzable.
 */
export function FlowList({
  model,
  selectedId,
  onSelect,
}: {
  model: FlowModel
  selectedId: string | null
  onSelect: (id: string) => void
}) {
  const rows = [...model.chain, ...model.exits, ...model.retired]
  const sinSalida = model.chain.filter((v) => v.outgoing.length === 0).length

  return (
    <div className="overflow-hidden rounded-2xl border border-(--color-line) bg-(--color-surface)">
      <div className="overflow-x-auto">
        <div className="min-w-[900px]">
          <div
            className={cn(
              COLS,
              'border-b border-(--color-line) bg-(--color-paper-soft) px-5 py-2.5 text-[10.5px] font-semibold tracking-[0.08em] text-(--color-ink-faint) uppercase',
            )}
          >
            <div>Orden</div>
            <div>Fase</div>
            <div>Vehículos</div>
            <div>Qué pide para entrar</div>
            <div>Llega desde</div>
            <div>Va hacia</div>
            <div className="text-right">Umbral</div>
          </div>

          {rows.map((vm) => (
            <FlowListRow
              key={vm.state.id}
              vm={vm}
              selected={vm.state.id === selectedId}
              onSelect={() => onSelect(vm.state.id)}
            />
          ))}
        </div>
      </div>

      <div className="flex items-center gap-2.5 bg-(--color-paper-soft) px-5 py-3">
        <Info size={14} className="flex-none text-(--color-ink-faint)" />
        <span className="text-[12.5px] text-(--color-ink-faint)">
          {sinSalida > 0
            ? `«Va hacia 0» significa sin salida: el vehículo entra y no puede seguir. ${
                sinSalida === 1 ? 'Una fase está' : `${sinSalida} fases están`
              } así hoy.`
            : 'Ninguna fase quedó sin salida: de todas se puede seguir avanzando. «Llega desde 0» en la primera fila es correcto — es el estado inicial.'}
        </span>
      </div>
    </div>
  )
}

function FlowListRow({
  vm,
  selected,
  onSelect,
}: {
  vm: FlowStateVM
  selected: boolean
  onSelect: () => void
}) {
  const { state } = vm
  const unreachable = vm.incoming.length === 0 && !state.is_initial
  const dead = vm.outgoing.length === 0 && !state.is_final

  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        COLS,
        'w-full items-center border-b border-(--color-line) px-5 py-3 text-left last:border-b-0',
        selected ? 'bg-(--color-copper-soft)' : 'hover:bg-(--color-paper-soft)',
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

      <div className="text-right text-[12px] text-(--color-ink-faint)">
        {vm.staleDays} d{vm.staleInherited ? ' · heredado' : ''}
      </div>
    </button>
  )
}
