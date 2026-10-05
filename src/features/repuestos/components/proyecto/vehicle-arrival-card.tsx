'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Truck } from 'lucide-react'
import { setPartProjectArrivalDate } from '../../actions/project-detail-actions'
import { formatDateInput, parseDateInput } from '../../lib/date-input'
import { describeArrival, type VehicleArrival } from '../../lib/vehicle-arrival'
import type { VehicleDisplayMode } from '../../lib/vehicle-display'

/**
 * De dónde sale la fecha de una unidad China (C6, §3.5): la primera entrada de la unidad a la fase
 * marcada como llegada en la pestaña China. Los mismos cinco estados que los de un vehículo.
 */
function explainChina(arrival: VehicleArrival): string {
  const phase = arrival.phaseName ? `«${arrival.phaseName}»` : null
  switch (arrival.status) {
    case 'arrived':
      return `Es la primera vez que la unidad entró a ${phase ?? 'la fase de llegada'} en el flujo China.`
    case 'passed':
      return `La unidad ya está en ${phase ?? 'la fase de llegada'} o más adelante, pero nunca pasó por ella: no hay fecha registrada.`
    case 'ended':
      return `La unidad terminó en una fase final sin haber pasado nunca por ${phase ?? 'la fase de llegada'}: se toma como que no llegó y no cumple el requisito «Llegó el vehículo».`
    case 'pending':
      return `Se registra cuando la unidad entra a ${phase ?? 'la fase de llegada'} en el flujo China.`
    case 'unconfigured':
      return 'Ninguna fase del flujo China está marcada como llegada para repuestos: se marca en Configuración → Flujos, pestaña China.'
  }
}

/**
 * H10 (docs/flujos-por-origen.md §3.3): una espera de un repuesto a una fase de su vehículo USA
 * «no aplica» cuando el vehículo está en la papelera o ya se purgó. «No se puede leer» también
 * cubre a quien no tiene acceso a un vehículo vivo, donde la base SÍ aplica la espera (la
 * evalúa con todo a la vista), por eso la frase habla de la papelera y no de «no se puede leer».
 */
const UNAVAILABLE_WAITS_NOTE =
  'Mientras el vehículo esté en la papelera (o si ya se purgó), las esperas de los repuestos a una fase del vehículo no aplican.'

/** De dónde sale la fecha, dicho para quien mira (§8). */
function explain(
  arrival: VehicleArrival,
  vehicleMode: VehicleDisplayMode,
): string {
  if (arrival.flow === 'china') {
    return explainChina(arrival)
  }
  const phase = arrival.phaseName ? `«${arrival.phaseName}»` : null
  if (arrival.basis === 'manual') {
    return vehicleMode === 'unavailable'
      ? 'El vehículo no se puede leer (está en la papelera o no tenés acceso): la fecha la carga quien lleva el proyecto.'
      : 'Fuera del inventario: la fecha la carga quien lleva el proyecto.'
  }
  switch (arrival.status) {
    case 'arrived':
      return `Es la primera vez que el vehículo entró a ${phase ?? 'la fase de llegada'} en logística.`
    case 'passed':
      return `El vehículo ya está en ${phase ?? 'la fase de llegada'} o más adelante, pero nunca pasó por ella: no hay fecha registrada.`
    case 'ended':
      return `El vehículo terminó en una fase final sin haber pasado nunca por ${phase ?? 'la fase de llegada'}: se toma como que no llegó y no cumple el requisito «Llegó el vehículo».`
    case 'pending':
      return `Se registra cuando el vehículo entra a ${phase ?? 'la fase de llegada'} en logística.`
    case 'unconfigured':
      return 'Ninguna fase del flujo de vehículos está marcada como llegada para repuestos: se marca en Configuración → Flujos.'
  }
}

/**
 * La tarjeta «Llegada del vehículo» del proyecto (B5, §8): si llegó y cuándo, o
 * cuándo se espera. **La fecha de un vehículo del inventario sale del historial
 * de logística y no se edita acá**; la de un externo o de uno que no se puede
 * leer es manual, y la edita quien tiene `parts.project.write` (`canEdit`).
 *
 * Presentacional salvo el formulario de la fecha manual, que sólo existe para
 * ese caso.
 */
export function VehicleArrivalCard({
  projectId,
  arrival,
  vehicleMode,
  canEdit,
}: {
  projectId: string
  arrival: VehicleArrival
  vehicleMode: VehicleDisplayMode
  canEdit: boolean
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [text, setText] = useState(formatDateInput(arrival.arrivedOn))
  const description = describeArrival(arrival)
  const manual = arrival.basis === 'manual'
  // C6: el proyecto de una unidad China dice «unidad» (la regla y los cinco estados son los mismos).
  const title =
    arrival.flow === 'china' ? 'Llegada de la unidad' : 'Llegada del vehículo'

  function save(arrivedOn: string | null) {
    startTransition(async () => {
      const result = await setPartProjectArrivalDate({ projectId, arrivedOn })
      if (result.error) {
        toast.error(result.error)
        return
      }
      toast.success(
        arrivedOn ? 'Fecha de llegada guardada.' : 'Fecha de llegada quitada.',
      )
      router.refresh()
    })
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const parsed = parseDateInput(text)
    if (!parsed.ok) {
      toast.error(parsed.error)
      return
    }
    save(parsed.iso)
  }

  return (
    <section
      aria-label={title}
      data-arrival={arrival.status}
      className="card space-y-2 px-4 py-3 text-[13px]"
    >
      <h2 className="m-0 flex items-center gap-1.5 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
        <Truck size={12} aria-hidden /> {title}
      </h2>

      <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span
          className={
            description.tone === 'done'
              ? 'badge badge-pine'
              : description.tone === 'ended'
                ? 'badge badge-rust'
                : description.tone === 'muted'
                  ? 'badge'
                  : 'font-semibold text-(--color-ink)'
          }
        >
          {description.label}
        </span>
        {description.etaLabel && (
          <span className="tabular text-(--color-ink-soft)">
            {description.etaLabel}
          </span>
        )}
      </p>

      <p className="m-0 text-[12px] leading-relaxed text-(--color-ink-faint)">
        {explain(arrival, vehicleMode)}
      </p>

      {vehicleMode === 'unavailable' && (
        <p
          data-testid="arrival-wait-note"
          className="m-0 text-[12px] leading-relaxed text-(--color-ink-faint)"
        >
          {UNAVAILABLE_WAITS_NOTE}
        </p>
      )}

      {manual && canEdit && (
        <form
          onSubmit={submit}
          className="flex flex-wrap items-center gap-2 pt-1"
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="dd/mm/aaaa"
            inputMode="numeric"
            aria-label="Fecha de llegada del vehículo"
            disabled={pending}
            className="input w-36 font-mono"
          />
          <button
            type="submit"
            disabled={pending}
            className="btn btn-primary btn-sm"
          >
            Guardar fecha
          </button>
          {arrival.arrivedOn && (
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setText('')
                save(null)
              }}
              className="btn btn-ghost btn-sm"
            >
              Quitar
            </button>
          )}
        </form>
      )}
    </section>
  )
}
