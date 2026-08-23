import { PanelCard } from './panel-card'
import { BarChart, type BarChartRow } from './bar-chart'
import type { PhaseFolder } from '../../queries/logistics-folders'

/**
 * Vehículos por fase (§2.2.2, métrica #2). Barras horizontales **en el orden
 * de la cadena**, no por magnitud: la pregunta es "dónde se acumula el flujo",
 * y reordenar por tamaño rompe justamente esa lectura.
 *
 * El color de cada fase va como punto junto a la etiqueta, nunca como relleno
 * de la barra — los colores de `vehicle_states` no pasan el validador como
 * paleta (ver `--viz-*` en `globals.css`).
 */
export function PhaseCountCard({ folders }: { folders: PhaseFolder[] }) {
  const rows: BarChartRow[] = folders.map((f) => ({
    id: f.stateId,
    label: f.name,
    value: f.count,
    dotColor: f.color,
  }))

  return (
    <PanelCard
      title="Vehículos por fase"
      hint="En el orden de la cadena de importación."
    >
      <BarChart
        rows={rows}
        unit="veh."
        emptyLabel="Ninguna fase tiene vehículos con este filtro."
      />
    </PanelCard>
  )
}
