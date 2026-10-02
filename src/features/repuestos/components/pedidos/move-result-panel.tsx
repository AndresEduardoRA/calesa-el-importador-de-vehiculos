'use client'

import { Check, RefreshCw, TriangleAlert, X } from 'lucide-react'
import {
  describeSummary,
  summarizeMove,
  type MoveOutcome,
} from '../../lib/batch-move'

/** Un resultado con lo que la persona necesita para reconocer cada repuesto. */
export interface MoveResultRow {
  outcome: MoveOutcome
  description: string
  vehicleLabel: string
}

export interface MoveResultView {
  toStateName: string
  rows: MoveResultRow[]
}

/**
 * Qué pasó con cada repuesto del lote: **ítem por ítem**, cuáles se movieron y
 * por qué no los demás. El motivo de cada uno es el de la base (sin transición,
 * falta un requisito, un rol que no alcanza…); el conflicto de edición
 * concurrente (PT409, «alguien lo movió») se dice con su propio texto y ofrece
 * recargar la hoja.
 *
 * Presentacional. Persiste hasta que se cierra: un toast no alcanza para leer
 * doce motivos distintos.
 */
export function MoveResultPanel({
  result,
  onClose,
  onReload,
}: {
  result: MoveResultView
  onClose: () => void
  onReload: () => void
}) {
  const outcomes = result.rows.map((r) => r.outcome)
  const summary = summarizeMove(outcomes)
  const failed = result.rows.filter((r) => !r.outcome.ok)
  const moved = result.rows.filter((r) => r.outcome.ok)

  return (
    <section
      aria-label="Resultado del movimiento"
      aria-live="polite"
      className="card space-y-3 p-4"
    >
      <header className="flex flex-wrap items-center gap-2">
        {summary.failed === 0 ? (
          <Check size={16} className="text-(--color-pine-ink)" aria-hidden />
        ) : (
          <TriangleAlert
            size={16}
            className="text-(--color-rust-ink)"
            aria-hidden
          />
        )}
        <h2 className="m-0 text-sm font-semibold text-(--color-ink)">
          {describeSummary(summary)}
        </h2>
        <span className="text-xs text-(--color-ink-faint)">
          Destino: {result.toStateName}
        </span>
        <span className="flex-1" />
        {summary.conflicts > 0 && (
          <button type="button" onClick={onReload} className="btn btn-sm">
            <RefreshCw size={13} /> Recargar la hoja
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          className="btn btn-ghost btn-sm"
          aria-label="Cerrar el resultado"
        >
          <X size={13} />
        </button>
      </header>

      {failed.length > 0 && (
        <div>
          <p className="m-0 mb-1.5 text-xs font-medium text-(--color-ink-faint)">
            No se movieron
          </p>
          <ul className="m-0 list-none space-y-1.5 p-0">
            {failed.map(({ outcome, description, vehicleLabel }) => (
              <li
                key={outcome.itemId}
                data-outcome="failed"
                className="rounded-lg border border-(--color-line) bg-(--color-paper-soft) px-3 py-2 text-[12.5px]"
              >
                <span className="font-medium text-(--color-ink)">
                  {description}
                </span>{' '}
                <span className="text-(--color-ink-faint)">
                  · {vehicleLabel}
                </span>
                <span className="block text-(--color-rust-ink)">
                  {outcome.reason}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {moved.length > 0 && (
        <div>
          <p className="m-0 mb-1.5 text-xs font-medium text-(--color-ink-faint)">
            Se movieron
          </p>
          <ul className="m-0 list-none space-y-1 p-0">
            {moved.map(({ outcome, description, vehicleLabel }) => (
              <li
                key={outcome.itemId}
                data-outcome="moved"
                className="flex items-center gap-2 text-[12.5px] text-(--color-ink-soft)"
              >
                <Check
                  size={13}
                  className="shrink-0 text-(--color-pine-ink)"
                  aria-hidden
                />
                <span className="truncate">
                  <span className="font-medium text-(--color-ink)">
                    {description}
                  </span>{' '}
                  · {vehicleLabel}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
