import { ArrowRight, Plus, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { VehicleState, VehicleStateTransition } from '@/types/database'

export function FlowList({
  states,
  transitions,
  selectedId,
  busy,
  onSelect,
  onRemoveTransition,
}: {
  states: VehicleState[]
  transitions: VehicleStateTransition[]
  selectedId: string | null
  busy: boolean
  onSelect: (id: string) => void
  onRemoveTransition: (id: string) => void
}) {
  const byId = new Map(states.map((s) => [s.id, s]))

  return (
    <div className="min-w-0 overflow-hidden rounded-2xl border border-(--color-line)">
      {states.map((state) => {
        const outs = transitions.filter((t) => t.from_state_id === state.id)
        return (
          <div
            key={state.id}
            className="flex flex-wrap items-center gap-2.5 border-b border-(--color-line) px-4 py-3 last:border-b-0"
          >
            <button
              type="button"
              onClick={() => onSelect(state.id)}
              className={cn(
                'inline-flex flex-none items-center gap-1.5 rounded-full border bg-(--color-card-bg) px-2.5 py-1 text-[12.5px] font-medium text-(--color-ink)',
                state.id === selectedId
                  ? 'border-(--color-copper)'
                  : 'border-(--color-line)',
              )}
              style={{ boxShadow: `inset 4px 0 0 ${state.color}` }}
            >
              {state.name}
            </button>
            <ArrowRight
              size={14}
              className="flex-none text-(--color-ink-faint)"
            />
            <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
              {outs.map((t) => {
                const target = byId.get(t.to_state_id)
                return (
                  <span
                    key={t.id}
                    className="inline-flex items-center gap-1 rounded-full border border-(--color-line) bg-(--color-paper-soft) px-2 py-0.5 text-[11.5px] text-(--color-ink-soft)"
                  >
                    {target?.name ?? '?'}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onRemoveTransition(t.id)}
                      aria-label={`Quitar salto a ${target?.name ?? ''}`}
                    >
                      <X size={10} className="text-(--color-ink-faint)" />
                    </button>
                  </span>
                )
              })}
              {outs.length === 0 && (
                <span className="text-xs text-(--color-ink-faint)">
                  sin salidas · estado final
                </span>
              )}
              <button
                type="button"
                onClick={() => onSelect(state.id)}
                className="inline-flex items-center gap-1 rounded-full border border-dashed border-(--color-line-strong) px-2.5 py-0.5 text-[11.5px] text-(--color-ink-soft)"
              >
                <Plus size={10} /> Añadir
              </button>
            </div>
          </div>
        )
      })}
      {states.length === 0 && (
        <p className="px-4 py-6 text-center text-sm text-(--color-ink-faint)">
          Sin estados configurados.
        </p>
      )}
    </div>
  )
}
