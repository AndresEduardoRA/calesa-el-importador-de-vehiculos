'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, Loader2, Lock } from 'lucide-react'
import { toast } from 'sonner'

/**
 * La celda «Siguiente», que además es la acción.
 *
 * **Desvío declarado del prototipo**: ahí esta columna es solo texto y el
 * botón `Avanzar` vive en la Bandeja del día. Se trae acá porque es el único
 * camino feliz de una pantalla que ya muestra el destino resuelto, y porque
 * §A.3 deja claro que avanzar un vehículo no necesita modal ni nota — el
 * `p_note` libre es cosa de `StateChanger`, que sigue existiendo para
 * retroceder, saltar y cancelar (se llega desde el nombre del vehículo).
 *
 * Tres finales distintos, y ninguno es «no pasó nada»:
 *
 * · **Bloqueado** — se dice QUÉ falta, con el texto que ya redactó
 *   `computeTransitionBlock` (`Falta: Título de propiedad`), y el botón no se
 *   renderiza. No es adorno: `change_vehicle_state()` rechaza con un `P0001`
 *   genérico —`Faltan documentos obligatorios para "X": Y`— sin ningún código
 *   distinguible, así que el pre-cómputo es la única forma de explicarlo antes
 *   del clic. Si aun así el servidor rechaza (motivo desactualizado, carrera),
 *   su mensaje se muestra tal cual: la fuente de verdad sigue siendo él.
 * · **Sin destino** — fin de la cadena, o sin transición hacia adelante
 *   configurada. Se dice «Fin de la cadena», que NO es lo mismo que estar
 *   trabado.
 * · **Sin permiso** — el destino se muestra igual, en texto. Ver el estado de
 *   un vehículo es diagnóstico; moverlo es otra cosa.
 */
export function AdvanceCell({
  vehicleId,
  nextState,
  blockedReason,
  canAdvance,
  onAdvance,
}: {
  vehicleId: string
  nextState: { id: string; name: string } | null
  blockedReason: string | null
  canAdvance: boolean
  onAdvance: (
    vehicleId: string,
    toStateId: string,
    note: string | null,
  ) => Promise<{ ok?: boolean; error?: string }>
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  if (blockedReason) {
    return (
      <span
        className="inline-flex max-w-full items-center justify-end gap-1.5 text-right text-[12.5px] font-semibold text-(--color-rust-ink)"
        title={blockedReason}
      >
        <Lock size={11} className="shrink-0" />
        <span className="truncate">{blockedReason}</span>
      </span>
    )
  }

  if (!nextState) {
    return (
      <span className="text-[12.5px] text-(--color-ink-faint)">
        Fin de la cadena
      </span>
    )
  }

  if (!canAdvance) {
    return (
      <span className="block truncate text-[12.5px] font-medium text-(--color-pine-ink)">
        {nextState.name}
      </span>
    )
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        title={`Avanzar a "${nextState.name}"`}
        onClick={() => {
          setError(null)
          startTransition(async () => {
            const res = await onAdvance(vehicleId, nextState.id, null)
            if (res.error) {
              setError(res.error)
              return
            }
            toast.success(`Avanzó a "${nextState.name}"`)
            router.refresh()
          })
        }}
        className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-(--color-line) px-2 py-1 text-[12.5px] font-medium text-(--color-pine-ink) transition-colors hover:border-(--color-pine-ink)/40 hover:bg-(--color-pine-soft) disabled:opacity-60"
      >
        <span className="truncate">{nextState.name}</span>
        {pending ? (
          <Loader2 size={12} className="shrink-0 animate-spin" />
        ) : (
          <ArrowRight size={12} className="shrink-0" />
        )}
      </button>
      {error ? (
        <span className="max-w-full text-right text-[11px] text-(--color-rust-ink)">
          {error}
        </span>
      ) : null}
    </div>
  )
}
