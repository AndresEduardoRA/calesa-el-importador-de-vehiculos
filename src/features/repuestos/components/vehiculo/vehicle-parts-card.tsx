'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Wrench } from 'lucide-react'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { withReturnTo } from '@/lib/return-to'
import type { VehiclePick } from '@/features/vehiculos/components/subs/vehicle-combobox'
import { describeArrival } from '../../lib/vehicle-arrival'
import type { VehiclePartsCardData } from '../../queries/vehicle-parts-card'
import { NewProjectModal } from '../pedidos/new-project-modal'

export interface VehiclePartsCardProps {
  data: VehiclePartsCardData
  /** El vehículo de la ficha: el alta lo recibe ya elegido. */
  vehicle: NonNullable<VehiclePick>
}

/**
 * El contenido de la tarjeta «Repuestos» (B12), sin envoltorio propio, igual
 * que `VehicleTransportCardBody`: `VehiclePartsCard` la envuelve en una `card`
 * para `/logistica/vehiculo/[id]`; `/vehiculos/usa/[id]` la mete directo en un
 * `AccordionSection`. La página sólo la monta con `parts.project.read`.
 *
 * Es el estado **derivado** del proyecto (§6.8) y nada de costos. Un proyecto
 * cerrado se muestra como cerrado. Enlaza al proyecto con `returnTo` a esta
 * misma ficha.
 */
export function VehiclePartsCardBody({ data, vehicle }: VehiclePartsCardProps) {
  const returnTo = useCurrentReturnTo()
  const [creating, setCreating] = useState(false)
  const { project } = data

  if (!project) {
    return (
      <div
        className="flex flex-wrap items-center justify-between gap-3 text-sm"
        data-parts-card="empty"
      >
        <span className="text-(--color-ink-soft)">Sin repuestos</span>
        {data.canCreate && (
          <>
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="btn btn-copper btn-sm"
            >
              Crear proyecto de repuestos
            </button>
            <NewProjectModal
              open={creating}
              onClose={() => setCreating(false)}
              initialVehicle={vehicle}
            />
          </>
        )}
      </div>
    )
  }

  const { status, arrival } = project
  const arrivalText = arrival ? describeArrival(arrival) : null

  return (
    <div className="space-y-3 text-sm" data-parts-card="project">
      <div className="flex flex-wrap items-center gap-2">
        {status.closed && (
          <span className="badge" data-parts-closed>
            Cerrado
          </span>
        )}
        {status.complete && <span className="badge badge-pine">Completo</span>}
      </div>

      {status.total === 0 ? (
        <p className="m-0 text-(--color-ink-soft)">
          Sin repuestos cargados todavía.
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0">
          {status.counts.map((phase) => (
            <li
              key={phase.id}
              data-phase-count={phase.name}
              className="flex items-center gap-1.5"
            >
              <span
                aria-hidden
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ background: phase.color }}
              />
              <span className="tabular font-semibold">{phase.count}</span>
              <span className="text-(--color-ink-soft)">{phase.name}</span>
            </li>
          ))}
        </ul>
      )}

      {project.truncated && (
        <p className="m-0 text-xs text-(--color-ink-faint)">
          Hay más repuestos de los que se pueden contar de una vez: los números
          son parciales.
        </p>
      )}

      {project.stockCount > 0 && (
        <p className="m-0 text-(--color-ink-soft)">
          <span className="tabular font-semibold">{project.stockCount}</span> en
          stock
        </p>
      )}

      {status.mostBehind && (
        <p className="m-0 text-(--color-ink-soft)">
          Fase más atrasada:{' '}
          <span className="font-medium text-(--color-ink)">
            {status.mostBehind.name}
          </span>
        </p>
      )}

      {arrivalText && (
        <p className="m-0 text-(--color-ink-soft)" data-parts-arrival>
          Vehículo: {arrivalText.label}
          {arrivalText.etaLabel ? ` · ${arrivalText.etaLabel}` : ''}
        </p>
      )}

      <Link
        href={withReturnTo(`/repuestos/proyectos/${project.id}`, returnTo)}
        className="btn btn-ghost btn-sm min-h-11 sm:min-h-0"
      >
        Ver proyecto
      </Link>
    </div>
  )
}

/** `VehiclePartsCardBody` con su propio `card` + título, para pantallas que no
 *  envuelven sus bloques en un `AccordionSection` (`/logistica/vehiculo/[id]`). */
export function VehiclePartsCard(props: VehiclePartsCardProps) {
  return (
    <div className="card p-5">
      <h3 className="mb-3 flex items-center gap-2 font-semibold">
        <Wrench size={16} className="text-(--color-copper-ink)" />
        Repuestos
      </h3>
      <VehiclePartsCardBody {...props} />
    </div>
  )
}
