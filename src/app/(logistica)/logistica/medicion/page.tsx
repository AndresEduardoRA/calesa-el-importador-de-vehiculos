import { notFound } from 'next/navigation'
import { Lock, AlertTriangle, Gauge } from 'lucide-react'
import { PageHeader } from '@/components/ui/ui'
import { FilterShell } from '@/components/ui/filters'
import {
  StatTile,
  StalledCard,
  PhaseCountCard,
  PhaseDurationCard,
  DocumentCoverageCard,
  ThroughputCard,
} from '@/features/logistica/components/panel'
import { buildLogisticsFilterGroups } from '@/features/logistica/lib/logistics-filters'
import { effectiveStaleThreshold } from '@/features/configuracion/lib/stale-policy'
import { bottleneckStateId } from '@/features/logistica/lib/phase-bottleneck'
import { getBoardPhaseStates } from '@/features/logistica/queries/board-states'
import { resolveLogisticsFilters } from '@/features/logistica/queries/shipment-groups'
import { getLogisticsPhaseFolders } from '@/features/logistica/queries/logistics-folders'
import { getDailyInboxCounts } from '@/features/logistica/queries/daily-inbox'
import {
  canReadLogisticsMetrics,
  getAvgDaysByPhase,
  getDocumentCoverage,
  getStalledCount,
  getThroughputByMonth,
} from '@/features/logistica/queries/logistics-metrics'
import type { FilterSearchParams } from '@/lib/filter-params'

export const dynamic = 'force-dynamic'

const days = new Intl.NumberFormat('es-BO', { maximumFractionDigits: 1 })

/**
 * Salvedad que muestran las dos tarjetas que NO pueden recortarse por
 * vehículo. `logistics_state_durations` viene pre-agregada por estado y el
 * historial no proyecta atributos del vehículo: recortarlas exigiría
 * consultar `logistics_state_spans` desde la app —que la propia migración
 * prohíbe, porque devuelve el historial entero— o una vista nueva.
 *
 * Se dice en la tarjeta en vez de ocultar los controles: esconder el filtro
 * daría a entender que no aplica a nada, y sí aplica a las otras tres.
 */
const VEHICLE_SCOPED_NOTE =
  'Esta tarjeta solo se recorta por fase: el resto de los filtros son del vehículo y este agregado no los proyecta.'

export default async function MedicionPage({
  searchParams,
}: {
  searchParams: Promise<FilterSearchParams>
}) {
  // La sección la abre el layout (`logistics.section.read`); Medición pide
  // además `logistics.read.all` (agregados de toda la operación), el mismo
  // gate que su ítem del menú. Sin ella la página no existe para quien mira:
  // un enlace directo da 404, no un panel vacío. Cada query lo repite.
  if (!(await canReadLogisticsMetrics())) {
    notFound()
  }

  const sp = await searchParams
  const filters = await resolveLogisticsFilters(sp)
  const [phases, stalled, folders, durations, coverage, throughput, inbox] =
    await Promise.all([
      getBoardPhaseStates(),
      getStalledCount(filters, sp.q),
      getLogisticsPhaseFolders(filters, sp.q),
      getAvgDaysByPhase(),
      getDocumentCoverage(filters, sp.q),
      getThroughputByMonth(filters),
      getDailyInboxCounts(),
    ])

  // `getAvgDaysByPhase()` es de F6 y no recibe filtros: devuelve las 12 fases
  // siempre. El recorte por fase se hace acá, sobre 12 filas en memoria —
  // cardinalidad fija, cuesta nada, y no hay que cambiarle la firma.
  const visibleDurations =
    filters.fases.length > 0
      ? durations.filter((d) => filters.fases.includes(d.stateId))
      : durations

  // ¿Hay algún filtro que las tarjetas agregadas no puedan honrar?
  const hasVehicleScopedFilter =
    filters.minDays != null ||
    filters.shipmentRef != null ||
    filters.declarationId != null ||
    filters.aforo.length > 0 ||
    filters.pendingDocsOnly != null ||
    Boolean(sp.q)

  // Bloqueados hoy no recibe ningún filtro de esta pantalla (RPC de alcance
  // completo, mismo que alimenta el badge de la sidebar y la Bandeja): si hay
  // cualquier filtro activo, el KPI lo tiene que avisar en vez de mentir que
  // está recortado.
  const hasAnyFilter = filters.fases.length > 0 || hasVehicleScopedFilter

  // Denominador de la marca vertical de "Dónde se pierde el tiempo":
  // el promedio ponderado por `closedSpans` de TODA la cadena
  // (las 12 fases, sin recortar por el filtro activo) — nunca el umbral, que
  // hoy está en NULL en las 12. Se calcula sobre `durations`, no
  // `visibleDurations`: filtrar a una sola fase no puede colapsar la marca a
  // ser igual a su propio valor.
  const durationsWithAvg = durations.filter((d) => d.avgDays != null)
  const totalClosedSpans = durationsWithAvg.reduce(
    (n, d) => n + d.closedSpans,
    0,
  )
  const chainAverageDays =
    totalClosedSpans > 0
      ? durationsWithAvg.reduce(
          (sum, d) => sum + d.avgDays! * d.closedSpans,
          0,
        ) / totalClosedSpans
      : null

  // Cuello de botella: mismo criterio y mismos datos que resalta
  // `PhaseDurationCard` de abajo, para que el KPI nombre la barra que el
  // chart ya destaca.
  const bottleneckId = bottleneckStateId(visibleDurations, stalled.policy)
  const bottleneck =
    bottleneckId != null
      ? (visibleDurations.find((d) => d.stateId === bottleneckId) ?? null)
      : null
  const bottleneckThreshold =
    bottleneck != null
      ? effectiveStaleThreshold(stalled.policy, bottleneck.staleAfterDays)
      : null
  // Umbral 0 = sin alerta: no hay contra qué medir un Δ.
  const bottleneckDelta =
    bottleneck?.avgDays != null &&
    bottleneckThreshold != null &&
    bottleneckThreshold > 0
      ? bottleneck.avgDays - bottleneckThreshold
      : null
  const bottleneckWeak = bottleneck != null && bottleneck.closedSpans <= 2

  const bottleneckHint =
    bottleneck?.avgDays == null || bottleneckThreshold == null
      ? 'Ninguna fase tiene estadías cerradas todavía.'
      : `${bottleneck.stateName}: ${
          bottleneckDelta != null && bottleneckDelta > 0
            ? `${days.format(bottleneckDelta)} d sobre el umbral de ${bottleneckThreshold} d.`
            : `la más lenta hoy, a ${days.format(bottleneck.avgDays)} d${
                bottleneckThreshold > 0
                  ? ` (umbral ${bottleneckThreshold} d)`
                  : ' (sin umbral)'
              }.`
        }${bottleneckWeak ? ` Dato débil: solo ${bottleneck.closedSpans} estadía${bottleneck.closedSpans === 1 ? '' : 's'} cerrada${bottleneck.closedSpans === 1 ? '' : 's'}.` : ''}`

  const blockedHint = `No pueden avanzar sin un documento aprobado.${hasAnyFilter ? ' No se recorta por los filtros de esta pantalla.' : ''}`

  const stalledHint = !stalled.policy.enabled
    ? 'La alerta por demora está apagada en el flujo de USA: ningún vehículo cuenta como trabado.'
    : stalled.allUseDefault
      ? `Sin permanencia mayor a ${stalled.policy.defaultDays} días (valor por defecto de configuración).`
      : 'Cada fase con su propio umbral; las que no lo definen usan el valor por defecto.'

  return (
    <section className="section space-y-6">
      <PageHeader
        title="Medición"
        subtitle="Dónde se acumula el flujo y cuánto tarda cada etapa."
      />

      <FilterShell
        storageKey="logistica"
        searchPlaceholder="Buscar por lote, nombre o VIN…"
        groups={buildLogisticsFilterGroups({ phases, groupings: false })}
      >
        <div className="space-y-4">
          {/* "Margen en riesgo" queda afuera a propósito — no hay ninguna
              métrica agregada de margen entre vehículos, y construirla es el
              reporte consolidado de márgenes que la feature ya declara
              pendiente. */}
          <div className="grid gap-4 md:grid-cols-3">
            <StatTile
              label="Bloqueados hoy"
              value={inbox?.counts.bloqueado ?? null}
              unit="vehículos"
              tone={
                inbox == null
                  ? 'neutral'
                  : inbox.counts.bloqueado > 0
                    ? 'critical'
                    : 'good'
              }
              icon={<Lock size={16} />}
              hint={
                inbox == null ? 'No se pudo calcular ahora mismo.' : blockedHint
              }
              emptyLabel="No se pudo calcular"
            />
            <StatTile
              label="Trabados +15 d"
              value={stalled.total}
              unit="vehículos"
              tone={stalled.total > 0 ? 'critical' : 'good'}
              icon={<AlertTriangle size={16} />}
              hint={stalledHint}
            />
            <StatTile
              label="Cuello de botella"
              value={
                bottleneck?.avgDays != null
                  ? days.format(bottleneck.avgDays)
                  : null
              }
              unit="días"
              tone={
                bottleneckDelta != null && bottleneckDelta > 0
                  ? 'critical'
                  : bottleneck != null
                    ? 'warn'
                    : 'neutral'
              }
              icon={<Gauge size={16} />}
              hint={bottleneckHint}
              emptyLabel="Sin datos"
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <StalledCard data={stalled} />
            <div className="lg:col-span-2">
              <PhaseCountCard folders={folders} />
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <PhaseDurationCard
              rows={visibleDurations}
              stalePolicy={stalled.policy}
              chainAverageDays={chainAverageDays}
              {...(hasVehicleScopedFilter
                ? { filterNote: VEHICLE_SCOPED_NOTE }
                : {})}
            />
            <ThroughputCard
              points={throughput}
              {...(hasVehicleScopedFilter
                ? { filterNote: VEHICLE_SCOPED_NOTE }
                : {})}
            />
          </div>

          <DocumentCoverageCard data={coverage} />
        </div>
      </FilterShell>
    </section>
  )
}
