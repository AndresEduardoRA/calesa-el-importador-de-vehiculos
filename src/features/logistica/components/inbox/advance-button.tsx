'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, Loader2 } from 'lucide-react'
import { toast } from 'sonner'

/**
 * El botón `Avanzar` de la Bandeja — **el único componente de esta pantalla con
 * una action**. Los otros tres grupos navegan: subir un documento, registrar un
 * pago y marcar un arribo son escrituras que viven en la ficha del vehículo,
 * en Declaraciones (G8) y en Embarques (G7), no acá.
 *
 * Sin modal y sin nota, como pide §A.3: la fila ya trae el destino resuelto en
 * el copy (`Pasa a Grúa a patio USA`), así que el clic no tiene nada que
 * preguntar. El `p_note` libre sigue siendo cosa de `StateChanger`, que existe
 * para retroceder, saltar y cancelar.
 *
 * Al confirmar, `router.refresh()`: la action ya revalidó `/logistica`, así que
 * la fila desaparece del grupo sola —el vehículo cambió de fase y con eso de
 * bucket— y el badge de la sidebar baja con ella, porque sale del mismo
 * conteo. No hay estado optimista: mover una fila antes de que el servidor
 * confirme es exactamente lo que no se quiere en una pantalla cuyo número es
 * su promesa.
 *
 * Si el servidor rechaza (motivo desactualizado, carrera con otra pestaña), su
 * mensaje se muestra tal cual debajo del botón: `change_vehicle_state()` es la
 * fuente de verdad, el pre-cómputo de bloqueo solo la anticipa.
 */
export function AdvanceButton({
  vehicleId,
  toStateId,
  toStateName,
  label,
  onAdvance,
}: {
  vehicleId: string
  toStateId: string
  toStateName: string
  label: string
  onAdvance: (
    vehicleId: string,
    toStateId: string,
    note: string | null,
  ) => Promise<{ ok?: boolean; error?: string }>
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  return (
    <div className="relative z-10 flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        title={`Avanzar a "${toStateName}"`}
        onClick={(e) => {
          // La fila entera es un enlace a la ficha del vehículo; el botón no
          // puede dispararlo de paso.
          e.stopPropagation()
          setError(null)
          startTransition(async () => {
            const res = await onAdvance(vehicleId, toStateId, null)
            if (res.error) {
              setError(res.error)
              return
            }
            toast.success(`Avanzó a "${toStateName}"`)
            router.refresh()
          })
        }}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-(--color-copper) px-3 text-[12.5px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
      >
        <span className="truncate">{label}</span>
        {pending ? (
          <Loader2 size={12} className="shrink-0 animate-spin" />
        ) : (
          <ArrowRight size={12} className="shrink-0" />
        )}
      </button>
      {error ? (
        <span className="max-w-[220px] text-right text-[11px] text-(--color-rust-ink)">
          {error}
        </span>
      ) : null}
    </div>
  )
}
