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

/** Los textos de la celda, que cambian con la base de la fórmula de cada
 * origen: el MSRP en China, el valor tabla en Compra dealer USA. */
export interface PolicyCellCopy {
  label: string
  manualNotice: string
  question: string
  /** «Sí: …», con el monto ya formateado. */
  yes: (amount: string) => string
  /** «No: …», con el monto ya formateado. */
  no: (amount: string) => string
}

/** El texto de siempre, el de China — es el default para que su cotizador y
 * su test no cambien. */
export const CHINA_POLICY_COPY: PolicyCellCopy = {
  label: 'Póliza (USD)',
  manualNotice:
    'La póliza es manual: no depende de la compra ni de la fórmula.',
  question:
    '¿La póliza debe pasar a ser independiente? Ignora la fórmula y no depende de la compra en China.',
  yes: (amount) => `la póliza queda fija en ${amount}; la compra no cambia.`,
  no: (amount) =>
    `se ajusta el MSRP para que la fórmula dé ${amount}; la compra lo sigue solo si está vinculada al MSRP.`,
}

/** Compra dealer USA: la base de la fórmula es el valor tabla. */
export const DEALER_POLICY_COPY: PolicyCellCopy = {
  label: 'Nacionalización (USD)',
  manualNotice:
    'La póliza es manual: no depende del valor tabla ni de la fórmula.',
  question:
    '¿La póliza debe pasar a ser independiente? Ignora la fórmula y no depende del valor tabla.',
  yes: (amount) =>
    `la póliza queda fija en ${amount}; el valor tabla no cambia.`,
  no: (amount) => `se ajusta el valor tabla para que la fórmula dé ${amount}.`,
}

/**
 * La celda de la póliza (China y Compra dealer USA), con su modal y su aviso.
 * Nació en `china/` y se mudó acá al necesitarla también Compra dealer USA.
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
  copy = CHINA_POLICY_COPY,
  disabledReason,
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
  copy?: PolicyCellCopy
  /** Deshabilita la celda y dice por qué (Compra dealer USA, con USA → Chile: no hay póliza). */
  disabledReason?: string | undefined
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
        label={copy.label}
        value={value}
        onChange={handleChange}
        color="yellow"
        {...(disabledReason ? { disabledReason } : {})}
      />

      {manual && (
        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-orange-600 dark:text-orange-400">
          <span>{copy.manualNotice}</span>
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
        <p className="text-sm">{copy.question}</p>
        <ul className="m-0 mt-3 list-disc space-y-1.5 rounded-lg border border-(--color-line) bg-(--color-paper-soft) py-2.5 pr-3 pl-7 text-[12.5px] leading-relaxed marker:text-(--color-copper)">
          <li>
            <strong>Sí:</strong> {copy.yes(fmtUsd(pending ?? 0, live, 2))}
          </li>
          <li>
            <strong>No:</strong> {copy.no(fmtUsd(pending ?? 0, live, 2))}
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
