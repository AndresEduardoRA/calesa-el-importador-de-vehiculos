import { PanelCard } from './panel-card'
import { BarChart, type BarChartRow } from './bar-chart'
import type { PhaseDurationRow } from '../../queries/logistics-metrics'

const days = new Intl.NumberFormat('es-BO', { maximumFractionDigits: 1 })

/**
 * Días promedio por etapa contra su umbral, con el cuello de botella
 * destacado (§2.2.2, métricas #3 y #4).
 *
 * Tres decisiones que no son cosméticas:
 *
 * · **Una fase sin estadías cerradas NO dibuja una barra en cero.** Cero
 *   afirmaría que la etapa es instantánea; lo que pasa es que todavía nadie la
 *   terminó de recorrer. Va con su estado vacío explícito y sin barra.
 * · **Mediana y p90 se muestran junto al promedio**, no como adorno: el
 *   promedio de una duración es justo el estadístico que un outlier destruye
 *   (un vehículo trabado 300 días), y esta tarjeta es la que decide cuál es el
 *   cuello de botella. Si el promedio y la mediana se separan, la fase tiene
 *   dispersión, no un problema parejo.
 * · **El cuello de botella se elige por Δ contra el umbral**, no por magnitud
 *   pura: una etapa que dura 40 días con un umbral de 60 está mejor que una de
 *   20 con umbral de 10. Y se marca con texto además de color.
 */
export function PhaseDurationCard({
  rows,
  defaultThresholdDays,
  filterNote,
}: {
  rows: PhaseDurationRow[]
  /** `app_settings.logistics_stale_days_default`, para las fases sin umbral propio. */
  defaultThresholdDays: number
  /** Salvedad de filtros que esta tarjeta no puede honrar. */
  filterNote?: string
}) {
  const withData = rows.filter((r) => r.avgDays != null)

  // Δ contra el objetivo: cuánto se pasa (o le falta) al promedio respecto de
  // su umbral. Sin umbral útil, se cae a la magnitud.
  const score = (r: PhaseDurationRow): number => {
    const threshold = r.staleAfterDays ?? defaultThresholdDays
    return threshold > 0 ? r.avgDays! / threshold : r.avgDays!
  }
  const bottleneck =
    withData.length > 0
      ? withData.reduce((worst, r) => (score(r) > score(worst) ? r : worst))
      : null

  const anyOwnThreshold = rows.some((r) => r.staleAfterDays != null)

  const chartRows: BarChartRow[] = rows.map((r) => {
    const threshold = r.staleAfterDays ?? defaultThresholdDays
    const isBottleneck = bottleneck != null && r.stateId === bottleneck.stateId

    const meta =
      r.avgDays != null
        ? [
            r.medianDays != null
              ? `mediana ${days.format(r.medianDays)} d`
              : null,
            r.p90Days != null ? `p90 ${days.format(r.p90Days)} d` : null,
            `${r.closedSpans} ${r.closedSpans === 1 ? 'estadía' : 'estadías'}`,
            r.openSpans > 0 ? `${r.openSpans} en curso` : null,
          ]
            .filter(Boolean)
            .join(' · ')
        : r.openSpans > 0
          ? `${r.openSpans} en curso, ninguna terminada todavía`
          : 'Nadie pasó por esta fase todavía'

    return {
      id: r.stateId,
      label: r.stateName,
      value: r.avgDays,
      ...(r.avgDays != null ? { valueLabel: days.format(r.avgDays) } : {}),
      emptyLabel: 'Sin datos suficientes',
      meta,
      reference: threshold > 0 ? threshold : null,
      ...(threshold > 0
        ? {
            referenceLabel: `umbral ${threshold} d${r.staleAfterDays == null ? ' (por defecto)' : ''}`,
          }
        : {}),
      emphasis: isBottleneck,
      ...(isBottleneck ? { emphasisNote: 'Cuello de botella' } : {}),
      dotColor: r.color,
    }
  })

  return (
    <PanelCard
      title="Días promedio por etapa"
      hint="Solo estadías terminadas. La marca vertical de cada barra es su umbral."
      note={
        <>
          {anyOwnThreshold
            ? `Las fases sin umbral propio usan el valor por defecto de configuración (${defaultThresholdDays} días).`
            : rows.length === 1
              ? `Esta fase no define umbral propio: usa el valor por defecto de configuración (${defaultThresholdDays} días).`
              : `Ninguna fase define umbral propio: las ${rows.length} usan el valor por defecto de configuración (${defaultThresholdDays} días).`}
          {filterNote ? ` ${filterNote}` : ''}
        </>
      }
    >
      <BarChart
        rows={chartRows}
        unit="d"
        emptyLabel="Todavía no hay ninguna estadía terminada en estas fases."
      />
    </PanelCard>
  )
}
