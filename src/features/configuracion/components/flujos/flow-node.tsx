'use client'

import { Car, CircleAlert, Lock, Minus, Package } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  FLOW_STRUCTURE,
  requirementName,
  type FlowKind,
  type FlowStateVM,
} from '@/features/configuracion/lib/flow-model'
import {
  resolveFlowRules,
  type FlowRules,
} from '@/features/configuracion/lib/flow-rules'

/**
 * Un nodo de «El camino». Muestra orden, nombre, cuántos ítems están
 * parados ahí y qué documentos pide, con la lista desplegada debajo — el
 * prototipo la quiere visible sin un clic de por medio.
 *
 * El punto de color es **sólo** un ayudante de reconocimiento: nunca es el
 * único indicador, siempre va con el nombre al lado.
 */
export function FlowNode({
  kind = 'usa',
  rules = resolveFlowRules(kind),
  vm,
  selected,
  showRequirements,
  railLeft,
  railRight,
  onSelect,
}: {
  kind?: FlowKind
  rules?: FlowRules
  vm: FlowStateVM
  selected: boolean
  showRequirements: boolean
  railLeft: boolean
  railRight: boolean
  onSelect: () => void
}) {
  const { state, vehicles, requirements, blockingCount } = vm
  const caps = FLOW_STRUCTURE[kind]
  const CountIcon = kind === 'parts' ? Package : Car

  return (
    <div className="relative min-w-0">
      <span
        aria-hidden
        className={cn(
          'absolute top-6 left-0 h-0.5 w-1/2',
          railLeft ? 'bg-(--color-line-strong)' : 'bg-transparent',
        )}
      />
      <span
        aria-hidden
        className={cn(
          'absolute top-6 right-0 left-1/2 h-0.5',
          railRight ? 'bg-(--color-line-strong)' : 'bg-transparent',
        )}
      />

      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        className={cn(
          'relative mx-1 block w-[calc(100%-0.5rem)] rounded-xl border bg-(--color-surface) px-3 pt-3 pb-2.5 text-left transition',
          selected
            ? 'border-(--color-copper) ring-4 ring-(--color-copper)/12'
            : 'border-(--color-line) hover:border-(--color-line-strong)',
        )}
      >
        <div className="mb-2 flex items-center gap-1.5">
          <span
            className="h-2.5 w-2.5 flex-none rounded-full"
            style={{ background: state.color }}
          />
          <span className="min-w-0 flex-1 font-mono text-[10.5px] text-(--color-ink-faint)">
            #{state.sort_order}
          </span>
          {vm.duplicateOrder && (
            <span
              className="flex-none text-(--color-rust-ink)"
              title="Otra fase tiene este mismo número de orden"
            >
              <CircleAlert size={11} />
            </span>
          )}
          {state.is_initial && (
            <span className="badge badge-pine flex-none !px-1.5 !text-[9.5px]">
              inicio
            </span>
          )}
          {rules.logistics && !state.is_logistics_phase && (
            <span
              className="flex-none rounded-lg bg-(--color-surface-3) px-1.5 py-px text-[9.5px] font-semibold text-(--color-ink-soft)"
              title="No es fase de logística: no aparece en el tablero ni en Medición"
            >
              fuera
            </span>
          )}
        </div>

        <p
          className={cn(
            'm-0 mb-2 line-clamp-3 min-h-[3.25rem] text-[12.5px] leading-snug break-words',
            selected
              ? 'font-semibold text-(--color-ink)'
              : 'font-medium text-(--color-ink)',
          )}
        >
          {state.name}
        </p>

        <div className="flex items-center gap-2 border-t border-(--color-line) pt-2">
          <span
            className={cn(
              'flex items-center gap-1 font-mono text-[11px] font-semibold',
              vehicles >= 20
                ? 'text-(--color-rust-ink)'
                : vehicles === 0
                  ? 'text-(--color-ink-faint)'
                  : 'text-(--color-ink-soft)',
            )}
          >
            <CountIcon size={10} aria-label={caps.noun.many} />
            {vehicles}
          </span>
          <span className="flex-1" />
          {requirements.length > 0 && (
            <span
              className={cn(
                'flex items-center gap-1 font-mono text-[11px] font-semibold',
                blockingCount > 0
                  ? 'text-(--color-rust-ink)'
                  : 'text-(--color-ink-faint)',
              )}
            >
              <Lock size={10} />
              {requirements.length}
            </span>
          )}
        </div>
      </button>

      {showRequirements && requirements.length > 0 && (
        <ul className="mx-1 mt-1.5 flex list-none flex-col gap-1 p-0">
          {requirements.map((r) => (
            <li
              key={r.id}
              className={cn(
                'flex items-start gap-1.5 text-[10.5px] leading-snug break-words',
                r.isBlocking
                  ? 'text-(--color-rust-ink)'
                  : 'text-(--color-ink-faint)',
              )}
            >
              {r.isBlocking ? (
                <Lock size={8} className="mt-1 flex-none" />
              ) : (
                <Minus size={8} className="mt-1 flex-none" />
              )}
              <span className="min-w-0 flex-1">{requirementName(r)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
