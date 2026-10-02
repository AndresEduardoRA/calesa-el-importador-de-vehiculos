'use client'

import { useId, useState } from 'react'

/**
 * Agregar una nota a la bitácora del repuesto, **con su propia fecha**: así se
 * cargan los comentarios del Excel, que cuentan algo que pasó antes de hoy. Sin
 * fecha vale hoy (la hora de Bolivia la pone el servidor); una fecha futura la
 * rechaza la action.
 */
export function AddNoteForm({
  onAdd,
}: {
  /** Devuelve `true` si se guardó (entonces se limpia el formulario). */
  onAdd: (body: string, happenedOn: string | null) => Promise<boolean>
}) {
  const bodyId = useId()
  const dateId = useId()
  const [body, setBody] = useState('')
  const [date, setDate] = useState('')
  const [pending, setPending] = useState(false)

  async function submit() {
    if (!body.trim() || pending) {
      return
    }
    setPending(true)
    const saved = await onAdd(body, date || null)
    setPending(false)
    if (saved) {
      setBody('')
      setDate('')
    }
  }

  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <label htmlFor={bodyId} className="sr-only">
        Nota
      </label>
      <textarea
        id={bodyId}
        value={body}
        rows={2}
        maxLength={2000}
        placeholder="Escribí una nota: qué pasó, con quién hablaste…"
        onChange={(e) => setBody(e.target.value)}
        className="w-full rounded-md border border-(--color-line) bg-(--color-surface) px-3 py-2 text-sm outline-none focus-visible:border-(--color-copper) focus-visible:ring-1 focus-visible:ring-(--color-copper)"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <label
            htmlFor={dateId}
            className="text-[12px] text-(--color-ink-soft)"
          >
            Fecha de la nota
          </label>
          <input
            id={dateId}
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-8 rounded-md border border-(--color-line) bg-(--color-surface) px-2 text-[12.5px]"
          />
          <span className="text-[11.5px] text-(--color-ink-faint)">
            Vacía = hoy
          </span>
        </div>
        <button
          type="submit"
          disabled={pending || body.trim() === ''}
          className="btn btn-copper btn-sm"
        >
          Agregar nota
        </button>
      </div>
    </form>
  )
}
