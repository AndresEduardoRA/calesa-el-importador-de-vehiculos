'use client'

import { useId, useState } from 'react'
import { StatePill } from '@/components/ui/ui'
import type { ItemActionResult, PedidoState } from '../../types'

/**
 * La fase del repuesto en el drawer y cómo moverlo, **con una nota** para el
 * historial. Sólo con `parts.item.advance`; sin ella se ve la fase y nada más.
 *
 * Las fases que se ofrecen son las alcanzables por una transición desde la
 * actual; si la base rechaza el movimiento (un requisito que falta, un rol que no
 * alcanza, otra persona lo movió antes) **el motivo se muestra tal cual** debajo
 * del botón: «Falta: Naviera», «Faltan documentos obligatorios…».
 */
export function ItemMoveForm({
  current,
  reachable,
  canAdvance,
  containerNoticeFor,
  onMove,
}: {
  current: PedidoState | undefined
  reachable: readonly PedidoState[]
  canAdvance: boolean
  /**
   * H9: por qué el repuesto queda trabado al elegir esa fase, cuando la siguiente pide el contenedor
   * y la fase actual no deja asignarlo (`containerAdvanceNotice`). `null` = nada que decir. La
   * pantalla no lista los requisitos de la fase destino (el motivo de un rechazo llega de la base);
   * éste es el único adelanto que da, y sólo para esta causa.
   */
  containerNoticeFor?: (toStateId: string) => string | null
  onMove: (toStateId: string, note: string | null) => Promise<ItemActionResult>
}) {
  const stateId = useId()
  const noteId = useId()
  const [to, setTo] = useState('')
  const [note, setNote] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    if (!to || pending) {
      return
    }
    setPending(true)
    setError(null)
    const result = await onMove(to, note.trim() || null)
    setPending(false)
    if (result.error) {
      setError(result.error)
      return
    }
    setTo('')
    setNote('')
  }

  const containerNotice =
    to && containerNoticeFor ? containerNoticeFor(to) : null

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm">
        <span className="text-(--color-ink-soft)">Fase actual</span>
        <StatePill name={current?.name ?? null} color={current?.color} />
      </div>

      {!canAdvance ? (
        <p className="m-0 text-[12.5px] text-(--color-ink-faint)">
          No tenés permiso para mover repuestos de fase.
        </p>
      ) : reachable.length === 0 ? (
        <p className="m-0 text-[12.5px] text-(--color-ink-faint)">
          No hay movimientos posibles desde esta fase.
        </p>
      ) : (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-44 flex-1">
              <label
                htmlFor={stateId}
                className="mb-1 block text-[12px] text-(--color-ink-soft)"
              >
                Mover a
              </label>
              <select
                id={stateId}
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="h-9 w-full rounded-md border border-(--color-line) bg-(--color-surface) px-2 text-sm"
              >
                <option value="">Elegí la fase…</option>
                {reachable.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={!to || pending}
              className="btn btn-copper btn-sm"
            >
              Mover
            </button>
          </div>
          <div>
            <label
              htmlFor={noteId}
              className="mb-1 block text-[12px] text-(--color-ink-soft)"
            >
              Nota del movimiento (opcional)
            </label>
            <input
              id={noteId}
              type="text"
              value={note}
              maxLength={1000}
              onChange={(e) => setNote(e.target.value)}
              className="h-9 w-full rounded-md border border-(--color-line) bg-(--color-surface) px-3 text-sm outline-none focus-visible:border-(--color-copper) focus-visible:ring-1 focus-visible:ring-(--color-copper)"
            />
          </div>
        </form>
      )}

      {canAdvance && containerNotice && (
        <p
          role="status"
          data-testid="container-advance-notice"
          className="m-0 rounded-md border border-(--color-line) bg-(--color-paper-soft) px-3 py-2 text-[12.5px] leading-relaxed text-(--color-ink-soft)"
        >
          {containerNotice}
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="m-0 rounded-md border border-(--color-rust)/40 bg-(--color-rust)/10 px-3 py-2 text-[12.5px] text-(--color-rust-ink)"
        >
          {error}
        </p>
      )}
    </div>
  )
}
