'use client'

import { useState } from 'react'
import { Modal } from '@/components/ui/modal'
import { XCell } from '@/features/cotizaciones/components/x-cell'
import { useLive } from '@/features/live/components/live-provider'
import { fmtUsd } from '@/lib/utils'

/** Motivo de las celdas que sólo alimentan la póliza cuando ésta es manual. */
export const POLICY_MANUAL_DISABLED_REASON = 'No aplica: la póliza es manual'

/**
 * Props para spreadear en una celda que sólo alimenta la póliza: con póliza
 * manual queda visible pero deshabilitada y con el motivo; si no, no agrega nada.
 */
export function policyManualCellProps(manual: boolean): {
  disabledReason?: string
} {
  return manual ? { disabledReason: POLICY_MANUAL_DISABLED_REASON } : {}
}

/**
 * La celda «Póliza (USD)» del cotizador China, con su modal y su aviso.
 *
 * - Póliza por fórmula: editar la celda NO aplica nada todavía; abre un modal
 *   que pregunta si la póliza pasa a ser independiente. «Sí» → `onMakeManual`;
 *   «No» → `onAdjustPurchase` (el comportamiento de siempre: despejar la
 *   base de la fórmula, que ahora es el MSRP). Cerrar el modal (X, Escape, clic afuera) no aplica nada.
 * - Póliza manual: editar actualiza el valor directo, sin modal, y debajo va el
 *   aviso con «Volver a calcular póliza».
 */
export function PolicyCell({
  value,
  manual,
  onMakeManual,
  onAdjustPurchase,
  onRecalculate,
}: {
  /** Póliza vigente (USD): la manual si la hay, si no la de la fórmula. */
  value: number
  manual: boolean
  /** «Sí» del modal, o editar la celda estando ya en manual. */
  onMakeManual: (v: number) => void
  /**
   * «No» del modal: despeja el MSRP (la base de la fórmula) para que la
   * fórmula dé ese valor. La compra lo sigue sólo si está vinculada. El nombre
   * es histórico: antes se despejaba la compra.
   */
  onAdjustPurchase: (v: number) => void
  /** «Volver a calcular póliza». */
  onRecalculate: () => void
}) {
  // Valor tipeado a la espera de la respuesta del modal. La celda sigue
  // mostrando `value`, así que cerrar sin responder "vuelve" sola.
  const [pending, setPending] = useState<number | null>(null)
  const live = useLive()

  function handleChange(v: number) {
    if (manual) {
      onMakeManual(v)
      return
    }
    // Salir de la celda sin cambiar nada no es una edición.
    if (v === value) {
      return
    }
    setPending(v)
  }

  function answer(apply: (v: number) => void) {
    if (pending !== null) {
      apply(pending)
    }
    setPending(null)
  }

  return (
    <div>
      <XCell
        label="Póliza (USD)"
        value={value}
        onChange={handleChange}
        color="yellow"
      />

      {manual && (
        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-orange-600 dark:text-orange-400">
          <span>
            La póliza es manual: no depende de la compra ni de la fórmula.
          </span>
          <button
            type="button"
            onClick={onRecalculate}
            className="font-medium underline hover:text-orange-700 dark:hover:text-orange-300"
          >
            Volver a calcular póliza
          </button>
        </p>
      )}

      <Modal
        open={pending !== null}
        onClose={() => setPending(null)}
        title="Póliza independiente"
        size="sm"
      >
        <p className="text-sm">
          ¿La póliza debe pasar a ser independiente? Ignora la fórmula y no
          depende de la compra en China.
        </p>
        <ul className="m-0 mt-3 list-disc space-y-1.5 rounded-lg border border-(--color-line) bg-(--color-paper-soft) py-2.5 pr-3 pl-7 text-[12.5px] leading-relaxed marker:text-(--color-copper)">
          <li>
            <strong>Sí:</strong> la póliza queda fija en{' '}
            {fmtUsd(pending ?? 0, live, 2)}; la compra no cambia.
          </li>
          <li>
            <strong>No:</strong> se ajusta el MSRP para que la fórmula dé{' '}
            {fmtUsd(pending ?? 0, live, 2)}; la compra lo sigue solo si está
            vinculada al MSRP.
          </li>
        </ul>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => answer(onAdjustPurchase)}
          >
            No
          </button>
          <button
            type="button"
            className="btn btn-copper btn-sm"
            onClick={() => answer(onMakeManual)}
          >
            Sí
          </button>
        </div>
      </Modal>
    </div>
  )
}
