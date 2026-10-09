'use client'

import { useState } from 'react'
import { Modal } from '@/components/ui/modal'
import { XCell } from '@/features/cotizaciones/components/x-cell'
import { useLive } from '@/features/live/components/live-provider'
import { fmtUsd } from '@/lib/utils'

/**
 * La celda del MSRP del cotizador China (en Live, «PRECIO BASE»), con su modal.
 *
 * Editarla a un valor distinto NO aplica nada todavía: abre un modal que
 * pregunta si el cambio también afecta a «Compra en china».
 * - «Sí» → `onApply(v, true)`: MSRP nuevo y compra vinculada (= MSRP).
 * - «No» → `onApply(v, false)`: MSRP nuevo y la compra se queda como estaba.
 * Cerrar el modal (X, Escape, clic afuera) no aplica nada. Qué le pasa al
 * estado en cada caso lo deciden `withMsrpLinkedPurchase` / `withMsrpFrozenPurchase`.
 */
export function MsrpCell({
  label,
  value,
  purchase,
  onApply,
}: {
  /** Etiqueta de la celda: «VALOR TABLA MSRP» o, en Live, «PRECIO BASE». */
  label: string
  /** MSRP vigente (USD). */
  value: number
  /** Compra en China vigente (USD): lo que «No» deja fijo. */
  purchase: number
  onApply: (msrp: number, affectsPurchase: boolean) => void
}) {
  // Valor tipeado a la espera de la respuesta del modal. La celda sigue
  // mostrando `value`, así que cerrar sin responder "vuelve" sola.
  const [pending, setPending] = useState<number | null>(null)
  const live = useLive()

  function handleChange(v: number) {
    // Salir de la celda sin cambiar nada no es una edición.
    if (v === value) {
      return
    }
    setPending(v)
  }

  function answer(affectsPurchase: boolean) {
    if (pending !== null) {
      onApply(pending, affectsPurchase)
    }
    setPending(null)
  }

  return (
    <>
      <XCell
        label={label}
        value={value}
        onChange={handleChange}
        color="yellow"
      />

      <Modal
        open={pending !== null}
        onClose={() => setPending(null)}
        title={`Cambio de ${label}`}
        size="sm"
      >
        <p className="text-sm">
          ¿El cambio de {label} a {fmtUsd(pending ?? 0, live, 2)} también afecta
          a «Compra en china»?
        </p>
        <ul className="m-0 mt-3 list-disc space-y-1.5 rounded-lg border border-(--color-line) bg-(--color-paper-soft) py-2.5 pr-3 pl-7 text-[12.5px] leading-relaxed marker:text-(--color-copper)">
          <li>
            <strong>Sí:</strong> la compra pasa a valer{' '}
            {fmtUsd(pending ?? 0, live, 2)}.
          </li>
          <li>
            <strong>No:</strong> la compra se queda en{' '}
            {fmtUsd(purchase, live, 2)}; la póliza sigue al nuevo {label}.
          </li>
        </ul>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => answer(false)}
          >
            No
          </button>
          <button
            type="button"
            className="btn btn-copper btn-sm"
            onClick={() => answer(true)}
          >
            Sí
          </button>
        </div>
      </Modal>
    </>
  )
}
