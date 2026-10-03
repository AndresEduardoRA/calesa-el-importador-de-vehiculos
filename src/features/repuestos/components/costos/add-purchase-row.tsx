'use client'

import { useRef, useState } from 'react'
import { Plus } from 'lucide-react'

/**
 * La fila de «registrar una compra» que cierra la hoja: se escribe qué se compró
 * y **Enter** la crea y deja el foco en el mismo campo para cargar la siguiente
 * (tres compras son tres Enter). La fecha de hoy, la cantidad 1 y la moneda USD
 * son los valores por defecto de la base; el resto se completa celda por celda.
 *
 * Los altas se encolan y el campo **nunca se bloquea** (un campo deshabilitado
 * pierde el foco, y con él la mano que ya está escribiendo la siguiente): se
 * crean en el orden en que se teclearon aunque el servidor tarde.
 */
export function AddPurchaseRow({
  columnCount,
  onAdd,
}: {
  /** Columnas de la tabla (para el `colSpan`). */
  columnCount: number
  /** Devuelve `true` si se creó (entonces no se restituye lo escrito). */
  onAdd: (description: string) => Promise<boolean>
}) {
  const [description, setDescription] = useState('')
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  function submit() {
    const text = description.trim()
    if (!text) {
      return
    }
    // El campo se vacía al instante; si el alta falla, vuelve lo escrito (salvo
    // que ya se haya empezado otra).
    setDescription('')
    queue.current = queue.current.then(async () => {
      const created = await onAdd(text)
      if (!created) {
        setDescription((current) => (current === '' ? text : current))
      }
    })
  }

  return (
    <tr className="bg-(--color-paper-soft)">
      <td colSpan={columnCount} className="px-2.5 py-2">
        <div className="sticky left-0 w-[min(calc(100vw-4rem),48rem)]">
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
              data-add-input
              type="text"
              value={description}
              maxLength={300}
              aria-label="Registrar una compra"
              placeholder="Registrar una compra: escribí qué se compró y Enter"
              onChange={(e) => setDescription(e.target.value)}
              className="h-8 min-w-48 flex-1 rounded-md border border-(--color-line) bg-(--color-surface) px-2 text-[12.5px] outline-none focus-visible:border-(--color-copper) focus-visible:ring-1 focus-visible:ring-(--color-copper)"
            />
            <button
              type="submit"
              disabled={description.trim() === ''}
              className="btn btn-copper btn-sm"
            >
              Registrar
            </button>
          </form>
        </div>
      </td>
    </tr>
  )
}
