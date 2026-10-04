'use client'

import { useState } from 'react'
import { Wrench } from 'lucide-react'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { withReturnTo } from '@/lib/return-to'
import type { ChinaUnitPick } from '@/features/china/types'
import type { VehiclePartsCardData } from '../../queries/vehicle-parts-card'
import { NewProjectModal } from '../pedidos/new-project-modal'
import { PartsProjectSummary } from './parts-project-summary'

export interface UnitPartsCardProps {
  data: VehiclePartsCardData
  /** La unidad de la ficha: el alta la recibe ya elegida. */
  unit: NonNullable<ChinaUnitPick>
}

/**
 * La tarjeta «Repuestos» de la ficha de una unidad China (C6, docs/flujos-por-origen.md §3.1, §12):
 * gemela de la de la ficha de un vehículo (`VehiclePartsCardBody`), con su propio `card` y título
 * porque la ficha de China no envuelve sus bloques en un acordeón. La página sólo la monta con
 * `parts.project.read`.
 *
 * Sin proyecto, con `parts.project.write` ofrece «Crear proyecto de repuestos» con la unidad ya
 * elegida; con proyecto, su estado **derivado** (§6.8), la llegada de la unidad y nada de costos.
 * Enlaza al proyecto con `returnTo` a esta misma ficha.
 */
export function UnitPartsCard({ data, unit }: UnitPartsCardProps) {
  const returnTo = useCurrentReturnTo()
  const [creating, setCreating] = useState(false)
  const { project } = data

  return (
    <section aria-label="Repuestos" className="card p-5">
      <h3 className="mb-3 flex items-center gap-2 font-semibold">
        <Wrench size={16} className="text-(--color-copper-ink)" />
        Repuestos
      </h3>
      {!project ? (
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
                initialChinaUnit={unit}
              />
            </>
          )}
        </div>
      ) : (
        <PartsProjectSummary
          project={project}
          arrivalSubject="Unidad"
          projectHref={withReturnTo(
            `/repuestos/proyectos/${project.id}`,
            returnTo,
          )}
        />
      )}
    </section>
  )
}
