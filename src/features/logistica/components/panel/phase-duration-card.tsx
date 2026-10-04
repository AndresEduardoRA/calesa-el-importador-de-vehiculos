import { PanelCard } from './panel-card'
import { BarChart, type BarChartRow } from './bar-chart'
import type { PhaseDurationRow } from '../../queries/logistics-metrics'
import type { StalePolicy } from '@/features/configuracion/lib/stale-policy'
import { bottleneckStateId } from '../../lib/phase-bottleneck'

const days = new Intl.NumberFormat('es-BO', { maximumFractionDigits: 1 })

/**
 * Días promedio por etapa contra el promedio de la cadena, con el cuello de
 * botella destacado (métricas #3 y #4).
 *
 * Cuatro decisiones que no son cosméticas:
 *
 * · **Una fase sin estadías cerradas NO dibuja una barra en cero.** Cero
 *   afirmaría que la etapa es instantánea; lo que pasa es que todavía nadie la
 *   terminó de recorrer. Va con su estado vacío explícito y sin barra.
 * · **Mediana y p90 se muestran junto al promedio**, no como adorno: el
 *   promedio de una duración es justo el estadístico que un outlier destruye
 *   (un vehículo trabado 300 días), y esta tarjeta es la que decide cuál es el
 *   cuello de botella. Si el promedio y la mediana se separan, la fase tiene
 *   dispersión, no un problema parejo.
 * · **La marca vertical es el promedio de TODA la cadena, no el umbral de la
 *   fase**: `stale_after_days` está en NULL en las 12 fases, y
 *   como el valor de cada barra ya es el promedio de esa misma fase, usarlo
 *   también como referencia sería tautológico (la marca coincidiría siempre
 *   con la punta de la barra). Una sola cifra —el promedio ponderado por
 *   `closedSpans` de las 12 fases, calculado por quien llama sobre el
 *   conjunto completo, sin recortar por filtro— compara cada fase contra "lo
 *   normal del flujo entero".
 * · **El cuello de botella se elige por Δ contra el umbral** (propio o el
 *   default de configuración), no por magnitud pura ni contra el promedio de
 *   la cadena: una etapa que dura 40 días con un umbral de 60 está mejor que
 *   una de 20 con umbral de 10. Es un criterio distinto del de la marca
 *   vertical a propósito (el umbral avisa que algo está trabado; la marca
 *   compara contra lo normal), y se marca con texto además de color.
 */
export function PhaseDurationCard({
  rows,
  stalePolicy,
  chainAverageDays,
  filterNote,
}: {
  rows: PhaseDurationRow[]
  /** La política de demora vigente, para el cuello de botella. */
  stalePolicy: StalePolicy
  /**
   * Promedio ponderado de TODA la cadena (12 fases, sin recortar por el
   * filtro activo). `null` si ninguna fase tiene todavía una estadía
   * cerrada. Denominador de la marca vertical, no del cuello de botella.
   */
  chainAverageDays: number | null
  /** Salvedad de filtros que esta tarjeta no puede honrar. */
  filterNote?: string
}) {
  // El Δ contra el umbral vive en `lib/phase-bottleneck.ts` desde G4: La cadena
  // marca el mismo cuello de botella y con dos copias podían señalar fases
  // distintas sobre los mismos datos.
  const bottleneckId = bottleneckStateId(rows, stalePolicy)

  const chartRows: BarChartRow[] = rows.map((r) => {
    const isBottleneck = bottleneckId != null && r.stateId === bottleneckId
    // Muestra chica: el promedio de 1 o 2 estadías cerradas no es lo mismo
    // que uno con veinte, aunque `BarChart` los dibuje igual de sólidos.
    const isWeak = r.avgDays != null && r.closedSpans <= 2

    const meta =
      r.avgDays != null
        ? [
            r.medianDays != null
              ? `mediana ${days.format(r.medianDays)} d`
              : null,
            r.p90Days != null ? `p90 ${days.format(r.p90Days)} d` : null,
            `${r.closedSpans} ${r.closedSpans === 1 ? 'estadía' : 'estadías'}${isWeak ? ' · dato débil' : ''}`,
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
      reference:
        chainAverageDays != null && chainAverageDays > 0
          ? chainAverageDays
          : null,
      ...(chainAverageDays != null && chainAverageDays > 0
        ? {
            referenceLabel: `promedio de la cadena ${days.format(chainAverageDays)} d`,
          }
        : {}),
      emphasis: isBottleneck,
      ...(isBottleneck ? { emphasisNote: 'Cuello de botella' } : {}),
      dotColor: r.color,
    }
  })

  return (
    <PanelCard
      title="Dónde se pierde el tiempo"
      hint="Solo estadías terminadas. La marca vertical es el promedio de toda la cadena."
      note={
        <>
          {chainAverageDays == null
            ? 'Todavía no hay ninguna estadía cerrada en la cadena: sin dato, no se dibuja marca.'
            : stalePolicy.enabled
              ? `El cuello de botella (resaltado) se elige por cuánto se pasa cada fase de su propio umbral de configuración (${stalePolicy.defaultDays} días por defecto), no por la marca de arriba.`
              : 'El cuello de botella (resaltado) es la fase más lenta: la alerta por demora está apagada, así que no hay umbral contra el cual medir.'}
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
