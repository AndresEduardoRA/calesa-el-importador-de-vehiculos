import { PanelCard } from './panel-card'
import { LineChart } from './line-chart'
import type { ThroughputPoint } from '../../queries/logistics-metrics'

/**
 * Avances en la cadena por mes (§2.2.2, métrica #7): tendencia → línea, una
 * sola serie, sin leyenda (el título la nombra).
 *
 * Cuenta tránsitos que ENTRARON a una fase logística, no vehículos: un mismo
 * vehículo aporta un punto cada vez que avanza. Es la medida de cuánto se
 * movió el flujo, que es lo que la tarjeta promete.
 */
export function ThroughputCard({
  points,
  filterNote,
}: {
  points: ThroughputPoint[]
  filterNote?: string
}) {
  const total = points.reduce((acc, p) => acc + p.count, 0)
  const avances = (n: number) => `${n} ${n === 1 ? 'avance' : 'avances'}`

  return (
    <PanelCard
      title="Avances en la cadena, por mes"
      hint="Cada vez que un vehículo entra a una fase logística. Últimos 12 meses."
      note={
        <>
          {avances(total)} en la ventana.
          {filterNote ? ` ${filterNote}` : ''}
        </>
      }
    >
      <LineChart
        points={points.map((p) => ({ label: p.label, value: p.count }))}
        formatValue={avances}
        emptyLabel="Sin movimientos en la ventana."
      />
    </PanelCard>
  )
}
