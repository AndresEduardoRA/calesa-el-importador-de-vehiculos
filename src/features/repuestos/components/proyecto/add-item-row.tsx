'use client'

import { useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import type { PedidoState } from '../../types'

/**
 * La fila de «agregar un repuesto» que cierra la tabla: una fila nueva al final,
 * como en el Excel. Escribir la descripción y apretar **Enter** lo crea y deja el
 * foco en el mismo campo para cargar el siguiente, así que tres repuestos son
 * tres Enter.
 *
 * El repuesto entra en la **fase inicial** (§6.8). Con una sola fase inicial
 * activa no hay nada que elegir; con más de una se pide cuál (el selector
 * aparece), y sin ninguna se explica por qué no se puede agregar.
 */
export function AddItemRow({
  columnCount,
  initialStates,
  onAdd,
}: {
  /** Columnas de la tabla (para el `colSpan`). */
  columnCount: number
  /** Las fases iniciales y activas. */
  initialStates: readonly PedidoState[]
  /** Devuelve `true` si se creó (entonces se limpia el campo). */
  onAdd: (description: string, stateId: string | null) => Promise<boolean>
}) {
  const [description, setDescription] = useState('')
  const [stateId, setStateId] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  // Los altas se encolan: se crean en el orden en que se teclearon aunque el
  // servidor tarde, y el campo **nunca se bloquea** (un campo deshabilitado
  // pierde el foco, y con él la mano que ya está escribiendo el siguiente).
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  const needsChoice = initialStates.length > 1

  function submit() {
    const text = description.trim()
    if (!text) {
      return
    }
    const chosen = needsChoice ? stateId || null : null
    // El campo se vacía al instante; si el alta falla, vuelve lo escrito (salvo
    // que ya se haya empezado otro).
    setDescription('')
    queue.current = queue.current.then(async () => {
      const created = await onAdd(text, chosen)
      if (!created) {
        setDescription((current) => (current === '' ? text : current))
      }
    })
  }

  return (
    <tr className="bg-(--color-paper-soft)">
      <td colSpan={columnCount} className="px-2.5 py-2">
        <div className="sticky left-0 w-[min(calc(100vw-4rem),48rem)]">
          {initialStates.length === 0 ? (
            <p className="m-0 text-[12.5px] text-(--color-ink-soft)">
              El flujo de repuestos no tiene una fase inicial activa: se arma en
              Flujo de fases antes de cargar repuestos.
            </p>
          ) : (
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                submit()
              }}
            >
              <Plus
                size={14}
                aria-hidden
                className="shrink-0 text-(--color-ink-faint)"
              />
              <input
                ref={inputRef}
                data-add-input
                type="text"
                value={description}
                maxLength={300}
                aria-label="Agregar un repuesto"
                placeholder="Agregar un repuesto: escribí y Enter"
                onChange={(e) => setDescription(e.target.value)}
                className="h-8 min-w-48 flex-1 rounded-md border border-(--color-line) bg-(--color-surface) px-2 text-[12.5px] outline-none focus-visible:border-(--color-copper) focus-visible:ring-1 focus-visible:ring-(--color-copper)"
              />
              {needsChoice && (
                <select
                  aria-label="Fase en la que entra"
                  value={stateId}
                  onChange={(e) => setStateId(e.target.value)}
                  className="h-8 rounded-md border border-(--color-line) bg-(--color-surface) px-2 text-[12.5px]"
                >
                  <option value="">¿En qué fase entra?</option>
                  {initialStates.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="submit"
                disabled={description.trim() === ''}
                className="btn btn-copper btn-sm"
              >
                Agregar
              </button>
            </form>
          )}
        </div>
      </td>
    </tr>
  )
}
