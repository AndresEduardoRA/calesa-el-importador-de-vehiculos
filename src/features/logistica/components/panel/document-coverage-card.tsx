import { PanelCard } from './panel-card'
import { Meter } from './meter'
import type { DocumentCoverageData } from '../../queries/logistics-metrics'

/**
 * Cobertura documental por etapa (§2.2.2, métrica #5): una fila de meters, uno
 * por etapa con requisitos. Una razón contra un límite es un meter — con 12
 * etapas, una torta serían 12 gajos ilegibles.
 *
 * Solo aparecen las etapas que TIENEN requisitos: un meter 0/0 no informa
 * nada. Lo esperado incluye los requisitos no bloqueantes, igual que el
 * checklist del detalle de vehículo.
 */
export function DocumentCoverageCard({ data }: { data: DocumentCoverageData }) {
  return (
    <PanelCard
      title="Documentación por etapa"
      hint="Aprobados sobre esperados, contando los vehículos que ya llegaron a cada etapa."
      {...(data.scanTruncated
        ? {
            note: 'Hay más vehículos que el tope de escaneo: estas cifras son parciales. Acotá con los filtros para leerlas completas.',
          }
        : {})}
    >
      {data.rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-(--color-ink-faint)">
          {data.noVehiclesInScope
            ? 'Ningún vehículo entra en este filtro, así que no hay documentación que medir.'
            : 'Ninguna etapa visible tiene requisitos documentales.'}
        </p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {data.rows.map((row) => (
            <Meter
              key={row.stateId}
              label={row.stateName}
              approved={row.approved}
              expected={row.expected}
              hint={`${row.vehicles} ${row.vehicles === 1 ? 'vehículo' : 'vehículos'} en o pasada la etapa`}
              emptyLabel="Ningún vehículo llegó todavía"
            />
          ))}
        </div>
      )}
    </PanelCard>
  )
}
