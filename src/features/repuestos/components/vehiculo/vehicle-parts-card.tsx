'use client'

import { useState } from 'react'
import { Wrench } from 'lucide-react'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { withReturnTo } from '@/lib/return-to'
import type { VehiclePick } from '@/features/vehiculos/components/subs/vehicle-combobox'
import type { VehiclePartsCardData } from '../../queries/vehicle-parts-card'
import { NewProjectModal } from '../pedidos/new-project-modal'
import { PartsProjectSummary } from './parts-project-summary'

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

  return (
    <PartsProjectSummary
      project={project}
      arrivalSubject="Vehículo"
      projectHref={withReturnTo(`/repuestos/proyectos/${project.id}`, returnTo)}
    />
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
