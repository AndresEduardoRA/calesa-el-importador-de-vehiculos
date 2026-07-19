'use client'

import { X } from 'lucide-react'
import type { PipelineStage, PipelineTransition } from '@/types/database'

export function TransitionsTab({
  stages,
  transitions,
  isFreeMode,
  showFree,
  realTransitions,
  onToggleFree,
  onSetTransition,
  onClearAll,
}: {
  stages: PipelineStage[]
  transitions: PipelineTransition[]
  isFreeMode: boolean
  showFree: boolean
  realTransitions: PipelineTransition[]
  onToggleFree: (free: boolean) => void
  onSetTransition: (fromId: string, toId: string, enabled: boolean) => void
  onClearAll: () => void
}) {
  return (
    <div className="space-y-4">
      <label className="flex items-center gap-2 cursor-pointer select-none">
        <div
          onClick={() =>
            onToggleFree(!showFree && realTransitions.length === 0)
          }
          className={`relative h-5 w-9 rounded-full transition-colors ${
            isFreeMode ? 'bg-(--color-copper)' : 'bg-(--color-line-strong)'
          }`}
        >
          <span
            className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
              isFreeMode ? 'translate-x-4' : 'translate-x-0.5'
            }`}
          />
        </div>
        <span className="text-sm font-medium">Transiciones libres</span>
        <span className="text-xs text-(--color-ink-faint)">
          {isFreeMode
            ? 'Cualquier movimiento está permitido'
            : 'Solo los pares marcados están permitidos'}
        </span>
      </label>

      {stages.length < 2 ? (
        <p className="text-sm text-(--color-ink-faint)">
          Necesitas al menos 2 etapas para configurar transiciones.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className="pb-2 pr-3 text-left text-xs font-medium text-(--color-ink-soft)">
                  De → A
                </th>
                {stages.map((s) => (
                  <th
                    key={s.id}
                    className="pb-2 px-2 text-center text-xs font-medium"
                    style={{
                      color: s.is_won
                        ? '#16a34a'
                        : s.is_lost
                          ? '#dc2626'
                          : 'var(--color-ink-soft)',
                    }}
                  >
                    {s.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {stages.map((from) => (
                <tr key={from.id} className="border-t border-(--color-line)">
                  <td
                    className="py-1.5 pr-3 text-xs font-medium"
                    style={{
                      color: from.is_won
                        ? '#16a34a'
                        : from.is_lost
                          ? '#dc2626'
                          : undefined,
                    }}
                  >
                    {from.name}
                  </td>
                  {stages.map((to) => (
                    <td key={to.id} className="py-1.5 px-2 text-center">
                      {from.id === to.id ? (
                        <span className="text-(--color-ink-faint)">—</span>
                      ) : (
                        <input
                          type="checkbox"
                          checked={transitions.some(
                            (t) =>
                              t.from_stage_id === from.id &&
                              t.to_stage_id === to.id &&
                              t.id !== '__placeholder__',
                          )}
                          onChange={(e) =>
                            onSetTransition(from.id, to.id, e.target.checked)
                          }
                          className="h-4 w-4 cursor-pointer accent-(--color-copper)"
                        />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-(--color-ink-faint)">
            Fila = desde, columna = hacia. Marca los pares permitidos.
          </p>
        </div>
      )}

      {realTransitions.length > 0 && (
        <button
          type="button"
          onClick={onClearAll}
          className="btn btn-ghost btn-sm text-(--color-rust)"
        >
          <X size={13} /> Quitar todas las restricciones
        </button>
      )}
    </div>
  )
}
