'use client'

import { useRef, useState } from 'react'
import { EDIT_CONTROL, VIEW_BUTTON } from './cell-styles'

export interface StateCellPhase {
  id: string
  name: string
  color: string
}

/**
 * La fase de un repuesto en la hoja. **No es una celda que se edita**: elegir
 * otra fase llama a `change_part_item_state` (transición, roles de la fase y
 * requisitos los decide la base), y si la base la rechaza el repuesto sigue donde
 * estaba y el motivo se muestra. Por eso sólo ofrece las fases a las que hay una
 * transición desde la actual (`reachable`); cuáles puede **de verdad** usar quien
 * mira lo sigue decidiendo la base.
 *
 * Sin `parts.item.advance`, o sin destinos posibles, es sólo texto: no se enfoca.
 * Mismo contrato de teclado que las celdas de selector: Enter o un clic abren,
 * Enter o salir confirman (una sola vez), Esc cancela.
 */
export function StateCell({
  current,
  reachable,
  canMove,
  pending,
  onMove,
}: {
  current: StateCellPhase
  reachable: readonly StateCellPhase[]
  canMove: boolean
  /** Hay un movimiento de este repuesto en vuelo. */
  pending: boolean
  onMove: (toStateId: string) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const settled = useRef(false)
  const buttonRef = useRef<HTMLButtonElement>(null)

  const label = (
    <span className="inline-flex items-center gap-1.5">
      <span
        aria-hidden
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ background: current.color }}
      />
      <span className="font-medium">{current.name}</span>
    </span>
  )

  if (!canMove || reachable.length === 0) {
    return (
      <span
        className="block min-h-8 px-2 py-1 text-[12.5px]"
        title={
          canMove
            ? 'Sin movimientos posibles desde esta fase'
            : 'No tenés permiso para mover repuestos de fase'
        }
      >
        {label}
      </span>
    )
  }

  function settle() {
    settled.current = true
    setDraft(null)
  }

  function commit() {
    if (settled.current || draft === null) {
      return
    }
    const next = draft
    settle()
    if (next !== current.id) {
      onMove(next)
    }
  }

  return (
    <div data-cell-state aria-busy={pending}>
      {draft === null ? (
        <button
          ref={buttonRef}
          type="button"
          data-cell-button
          disabled={pending}
          className={`${VIEW_BUTTON.cell} cursor-pointer`}
          onClick={() => {
            settled.current = false
            setDraft(current.id)
          }}
        >
          {label}
        </button>
      ) : (
        <select
          autoFocus
          aria-label="Mover a la fase"
          value={draft}
          className={EDIT_CONTROL.cell}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation()
              settle()
              requestAnimationFrame(() => buttonRef.current?.focus())
            } else if (e.key === 'Enter') {
              e.preventDefault()
              commit()
            }
          }}
        >
          <option value={current.id}>{current.name} (actual)</option>
          {reachable.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      )}
    </div>
  )
}
