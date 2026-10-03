'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import type { PartCurrency } from '@/types/database'
import { formatMoney } from '../../lib/item-format'
import type { PedidoState } from '../../types'

export interface AcceptPreviewItem {
  key: string
  description: string
  /** El precio del repuesto que nace: el total de la línea. */
  price: number
}

/**
 * «Aceptar la cotización»: antes de crear nada, **muestra qué repuestos se van a crear**
 * (descripción, precio, moneda) y en qué fase entran. Aceptar es una sola vez: la base
 * rechaza la segunda con un mensaje legible (PT409) que se muestra acá mismo, sin cerrar
 * el diálogo.
 *
 * Con más de una fase inicial activa, hay que elegir en cuál entran (la base lo pide).
 */
export function QuoteAcceptDialog({
  open,
  onClose,
  items,
  currency,
  initialStates,
  onConfirm,
}: {
  open: boolean
  onClose: () => void
  items: readonly AcceptPreviewItem[]
  currency: PartCurrency
  /** Las fases iniciales activas: una sola no se elige, varias sí. */
  initialStates: readonly PedidoState[]
  /** Acepta; devuelve el error (y si fue el de «ya aceptada») o nada si salió bien. */
  onConfirm: (
    stateId: string | null,
  ) => Promise<{ error: string; conflict?: boolean } | null>
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Aceptar la cotización"
      size="lg"
    >
      <AcceptForm
        items={items}
        currency={currency}
        initialStates={initialStates}
        onClose={onClose}
        onConfirm={onConfirm}
      />
    </Modal>
  )
}

function AcceptForm({
  items,
  currency,
  initialStates,
  onClose,
  onConfirm,
}: {
  items: readonly AcceptPreviewItem[]
  currency: PartCurrency
  initialStates: readonly PedidoState[]
  onClose: () => void
  onConfirm: (
    stateId: string | null,
  ) => Promise<{ error: string; conflict?: boolean } | null>
}) {
  const [stateId, setStateId] = useState<string>('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{
    text: string
    conflict: boolean
  } | null>(null)

  const needsChoice = initialStates.length > 1
  const phase = initialStates.length === 1 ? initialStates[0] : undefined
  const canConfirm = !pending && (!needsChoice || stateId !== '')
  const total =
    items.reduce((sum, i) => sum + Math.round(i.price * 100), 0) / 100

  async function confirm() {
    setPending(true)
    setError(null)
    const result = await onConfirm(needsChoice ? stateId : null)
    setPending(false)
    if (result) {
      setError({ text: result.error, conflict: result.conflict === true })
    }
  }

  return (
    <div className="space-y-4" data-testid="quote-accept-dialog">
      <p className="m-0 text-sm text-(--color-ink-soft)">
        Se van a crear{' '}
        <strong>
          {items.length} {items.length === 1 ? 'repuesto' : 'repuestos'}
        </strong>{' '}
        en el proyecto
        {phase ? (
          <>
            , en la fase <strong>{phase.name}</strong>
          </>
        ) : null}
        , con el total de cada línea como precio. Esto se hace una sola vez.
      </p>

      <div className="max-h-72 overflow-auto rounded-lg border border-(--color-line)">
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-(--color-line) bg-(--color-paper-soft) text-left text-[10.5px] tracking-[0.08em] uppercase text-(--color-ink-faint)">
              <th className="px-3 py-2 font-medium">Repuesto</th>
              <th className="px-3 py-2 text-right font-medium">Precio</th>
              <th className="px-3 py-2 font-medium">Moneda</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr
                key={item.key}
                data-accept-item
                className="border-b border-(--color-line)/60"
              >
                <td className="px-3 py-1.5">{item.description}</td>
                <td className="px-3 py-1.5 text-right font-mono tabular-nums">
                  {formatMoney(item.price)}
                </td>
                <td className="px-3 py-1.5">{currency}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-(--color-paper-soft) font-semibold">
              <td className="px-3 py-2">Total al cliente</td>
              <td className="px-3 py-2 text-right font-mono tabular-nums">
                {formatMoney(total)}
              </td>
              <td className="px-3 py-2">{currency}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {needsChoice && (
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Fase en la que entran</span>
          <select
            value={stateId}
            onChange={(e) => setStateId(e.target.value)}
            className="input"
            aria-label="Fase en la que entran los repuestos"
          >
            <option value="">Elegir…</option>
            {initialStates.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {error && (
        <p
          role="alert"
          data-conflict={error.conflict ? 'true' : undefined}
          className="m-0 rounded-lg border border-(--color-rust) bg-(--color-rust-soft) px-3 py-2 text-[13px] text-(--color-rust-ink)"
        >
          {error.text}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onClose}
          disabled={pending}
        >
          {error?.conflict ? 'Cerrar' : 'Cancelar'}
        </button>
        {!error?.conflict && (
          <button
            type="button"
            className="btn btn-copper btn-sm"
            disabled={!canConfirm}
            onClick={() => void confirm()}
          >
            {pending && (
              <Loader2 size={13} className="animate-spin" aria-hidden />
            )}
            Aceptar y crear los repuestos
          </button>
        )}
      </div>
    </div>
  )
}
