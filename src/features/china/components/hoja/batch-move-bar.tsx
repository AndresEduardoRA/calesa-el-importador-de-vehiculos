'use client'

import { ArrowRight, Loader2, X } from 'lucide-react'
import type { ChinaState } from '../../types'

/**
 * La barra del movimiento por lote: aparece cuando hay unidades seleccionadas y queda a la vista al
 * desplazar la hoja (`sticky`). Presentacional: el estado (destino, nota) y la llamada son de
 * `UnitsScreen`.
 *
 * El destino ofrece todas las fases **activas**: cuáles son alcanzables desde cada unidad lo decide
 * la base unidad por unidad (transición, requisitos, roles), y el resultado dice por qué no se movió
 * cada una de las que fallaron.
 */
export function BatchMoveBar({
  count,
  states,
  toStateId,
  note,
  pending,
  onToStateChange,
  onNoteChange,
  onMove,
  onClear,
}: {
  count: number
  states: ChinaState[]
  toStateId: string
  note: string
  pending: boolean
  onToStateChange: (id: string) => void
  onNoteChange: (note: string) => void
  onMove: () => void
  onClear: () => void
}) {
  const destinations = states.filter((s) => s.isActive)

  return (
    <div
      role="region"
      aria-label="Mover las unidades seleccionadas"
      className="card sticky bottom-3 z-20 flex flex-wrap items-center gap-2 p-3 shadow-theme-sm"
    >
      <span className="tabular text-sm font-semibold text-(--color-ink)">
        {count === 1 ? '1 seleccionada' : `${count} seleccionadas`}
      </span>

      <select
        value={toStateId}
        onChange={(e) => onToStateChange(e.target.value)}
        aria-label="Fase destino"
        className="select h-9 w-auto min-w-44"
        disabled={pending}
      >
        <option value="">Mover a la fase…</option>
        {destinations.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>

      <input
        type="text"
        value={note}
        onChange={(e) => onNoteChange(e.target.value)}
        maxLength={1000}
        placeholder="Nota para el historial (opcional)"
        aria-label="Nota del movimiento"
        className="input h-9 min-w-48 flex-1"
        disabled={pending}
      />

      <button
        type="button"
        onClick={onMove}
        disabled={pending || !toStateId}
        className="btn btn-copper btn-sm"
      >
        {pending ? (
          <Loader2 size={13} className="animate-spin" />
        ) : (
          <ArrowRight size={13} />
        )}
        Mover
      </button>
      <button
        type="button"
        onClick={onClear}
        disabled={pending}
        className="btn btn-ghost btn-sm"
        aria-label="Limpiar la selección"
      >
        <X size={13} /> Limpiar
      </button>
    </div>
  )
}
