'use client'

import { HelpCircle, X } from 'lucide-react'

export function ComoFuncionaPanel({ onClose }: { onClose: () => void }) {
  return (
    <div className="flex gap-3.5 rounded-xl border border-(--color-copper)/30 bg-(--color-copper)/5 p-4">
      <HelpCircle
        size={18}
        className="mt-0.5 shrink-0 text-(--color-copper-ink)"
      />
      <div className="min-w-0 flex-1">
        <p className="text-[13.5px] font-semibold">
          Se anota una vez acá, se elige en la operación, y el historial se arma
          solo.
        </p>
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-(--color-ink-soft)">
          Al cargar un gasto, un embarque o una DUI, la empresa sale de esta
          lista — nunca se escribe a mano.{' '}
          <strong className="font-semibold text-(--color-ink)">Privada</strong>{' '}
          la ves solo vos;{' '}
          <strong className="font-semibold text-(--color-ink)">
            compartida
          </strong>{' '}
          la usa todo el equipo. Al borrar una empresa, los gastos, embarques y
          declaraciones que la nombraban quedan sin empresa asociada.
        </p>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Cerrar"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-(--color-ink-faint) hover:bg-(--color-surface-2)"
      >
        <X size={14} />
      </button>
    </div>
  )
}
