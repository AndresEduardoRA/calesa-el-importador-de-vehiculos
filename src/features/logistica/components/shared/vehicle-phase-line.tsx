import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { StatePill } from '@/components/ui/ui'
import { withReturnTo } from '@/lib/return-to'
import { formatDaysInState } from '@/features/logistica/lib/days-in-state'
import type { VehiclePhase } from '@/features/logistica/queries/vehicle-phase.client'

/**
 * "¿Dónde está mi auto?" en una línea: fase actual + cuánto lleva ahí.
 *
 * Una sola pieza para las dos features que lo preguntan desde afuera de
 * logística —el drawer de lead y el de cotización—, para que la respuesta se
 * lea igual en las dos y siga el mismo `StatePill` que la lista, el tablero y
 * la ficha comercial. Vive en `logistica` porque el vocabulario de fases es
 * suyo; `leads` y `cotizaciones` lo consumen, como ya hacen con otras piezas
 * cruzadas del proyecto.
 *
 * `href` es opcional: solo se enlaza al detalle logístico donde el usuario
 * puede entrar (el drawer de cotización, por las claves de quien mira: la
 * sección de logística y el vehículo a su alcance). Sin él
 * la línea sigue siendo útil, solo que no navega.
 */
export function VehiclePhaseLine({
  phase,
  href,
  returnTo,
  className,
}: {
  phase: VehiclePhase
  href?: string | undefined
  returnTo?: string | undefined
  className?: string | undefined
}) {
  const content = (
    <>
      <StatePill name={phase.stateName} color={phase.stateColor} />
      <span className="text-xs text-(--color-ink-faint)">
        {formatDaysInState(phase.daysInState)}
      </span>
    </>
  )

  if (!href) {
    return (
      <div className={`flex items-center gap-2 ${className ?? ''}`}>
        {content}
      </div>
    )
  }

  return (
    <Link
      href={withReturnTo(href, returnTo)}
      className={`flex items-center gap-2 rounded transition-colors hover:text-(--color-copper) ${className ?? ''}`}
    >
      {content}
      <ChevronRight size={13} className="text-(--color-ink-faint)" />
    </Link>
  )
}
